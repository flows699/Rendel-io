import * as admin from 'firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import * as logger from 'firebase-functions/logger'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'
import { parseDoc } from '../parse'
import {
  BillSchema,
  OrderItemSchema,
  OrderSchema,
  PaymentCurrencySchema,
  SETTINGS_DOC_ID,
  SettingsSchema,
  payableMinor,
} from '../shared'

const SettleBillInput = z.object({
  billId: z.string().min(1),
  tipHuf: z.number().int().nonnegative(),
  currency: PaymentCurrencySchema,
  /** Amount handed over in the minor unit of `currency` (Ft, or euro cent). */
  paidAmountMinor: z.number().int().nonnegative(),
  /** Rate the client settled at, null for a HUF payment. */
  eurRateHuf: z.number().int().positive().nullable(),
})

/**
 * Settles one bill and, when it was the last one, closes the order and frees
 * the table — all inside a single transaction.
 *
 * This is the function that could not exist on the client. The "is every
 * other bill paid?" question is a *query*, and the client Firestore SDK
 * cannot run a query inside a transaction: markBillPaid had to collect the
 * sibling ids beforehand, so a bill created in between was simply absent from
 * the list and the table was freed with an unpaid bill on it. The Admin SDK
 * reads the query inside the transaction, which turns that race into a retry.
 *
 * It is also where the bill's total stops being a client claim: totalHuf is
 * recomputed from the item documents the bill actually references, and a bill
 * whose stored total disagrees is refused rather than settled.
 *
 * See docs/DECISIONS.md (2026-09-21) — this revises the 2026-02-15 decision.
 */
export const settleBill = onCall(async (request) => {
  const caller = requireRole(request, ['waiter', 'admin'])

  const parsed = SettleBillInput.safeParse(request.data)
  if (!parsed.success) {
    logger.warn('settleBill: invalid input', { issues: parsed.error.issues })
    throw new HttpsError('invalid-argument', 'Érvénytelen adat')
  }
  const { billId, tipHuf, currency, paidAmountMinor, eurRateHuf } = parsed.data

  const firestore = admin.firestore()

  try {
    await firestore.runTransaction(async (tx) => {
      // ── reads ───────────────────────────────────────────────────────────
      const billRef = firestore.doc(`bills/${billId}`)
      const billSnap = await tx.get(billRef)
      if (!billSnap.exists) {
        throw new HttpsError('not-found', 'A számla nem található')
      }
      const bill = parseDoc(BillSchema, billSnap, 'a számla')
      if (bill.paid) {
        throw new HttpsError('failed-precondition', 'A számla már ki van egyenlítve')
      }

      // orderId comes from the bill, never from the caller: the old client
      // code took an orderId parameter it had already read.
      const { orderId } = bill

      // The table comes from the order, not the bill: the browser writes the
      // bill and the rules cannot tie its tableId to the order, while the
      // order's tableId is frozen at creation by openOrder.
      const orderSnap = await tx.get(firestore.doc(`orders/${orderId}`))
      if (!orderSnap.exists) {
        throw new HttpsError('not-found', 'A rendelés nem található')
      }
      const order = parseDoc(OrderSchema, orderSnap, 'a rendelés')
      if (order.status !== 'open') {
        throw new HttpsError('failed-precondition', 'A rendelés már le van zárva')
      }
      const { tableId } = order

      const itemSnaps = await Promise.all(
        bill.itemIds.map((id) => tx.get(firestore.doc(`orders/${orderId}/items/${id}`))),
      )

      const siblingBills = await tx.get(
        firestore.collection('bills').where('orderId', '==', orderId),
      )
      const liveItems = await tx.get(
        firestore
          .collection(`orders/${orderId}/items`)
          .where('status', 'in', ['new', 'in_progress', 'ready', 'served']),
      )

      const settingsSnap =
        currency === 'EUR'
          ? await tx.get(firestore.doc(`settings/${SETTINGS_DOC_ID}`))
          : null

      // ── validation ──────────────────────────────────────────────────────
      let recomputedHuf = 0
      itemSnaps.forEach((snap, idx) => {
        if (!snap.exists) {
          throw new HttpsError('failed-precondition', 'A számla hiányzó tételre hivatkozik', {
            itemId: bill.itemIds[idx],
          })
        }
        const item = parseDoc(OrderItemSchema, snap, 'egy számlatétel')
        if (item.billId !== bill.id) {
          throw new HttpsError('failed-precondition', 'A számla és a tétel nem egymásra hivatkozik', {
            itemId: item.id,
          })
        }
        recomputedHuf += item.priceHufSnapshot * item.quantity
      })

      // firestore.rules cannot compare a bill's total against the documents
      // it references, so a waiter can write any totalHuf at creation time.
      // They can — and the server then refuses to settle it.
      if (recomputedHuf !== bill.totalHuf) {
        logger.warn('settleBill: stored total disagrees with the referenced items', {
          billId,
          storedHuf: bill.totalHuf,
          recomputedHuf,
        })
        throw new HttpsError('failed-precondition', 'BILL_TOTAL_MISMATCH', {
          storedHuf: bill.totalHuf,
          recomputedHuf,
        })
      }

      if (currency === 'HUF' && eurRateHuf !== null) {
        throw new HttpsError('invalid-argument', 'Forintos fizetéshez nem tartozhat árfolyam')
      }
      if (currency === 'EUR') {
        if (eurRateHuf === null) {
          throw new HttpsError('invalid-argument', 'Eurós fizetéshez árfolyam szükséges')
        }
        // The rate is a snapshot, but it must be the venue's rate — otherwise
        // the amount recorded as received is the waiter's to invent.
        const settings = settingsSnap?.exists
          ? parseDoc(SettingsSchema, settingsSnap, 'az árfolyam-beállítás')
          : null
        if (!settings || settings.eurRateHuf !== eurRateHuf) {
          throw new HttpsError('failed-precondition', 'Az árfolyam nem egyezik a beállítottal')
        }
      }

      const expectedMinor = payableMinor(bill.totalHuf, tipHuf, currency, eurRateHuf)
      if (paidAmountMinor !== expectedMinor) {
        throw new HttpsError('failed-precondition', 'A fizetett összeg nem egyezik a számlával', {
          expectedMinor,
        })
      }

      // The bill being settled right now counts as paid.
      const allPaid = siblingBills.docs.every((d) => d.id === billId || d.get('paid') === true)
      // Any non-cancelled line with no billId is revenue nobody has asked for
      // yet — including a round still at the bar, which the bar board drops
      // once the order closes. Queried here because `billId` missing is not
      // something Firestore can filter on server-side.
      const unbilledRemains = liveItems.docs.some((d) => !d.get('billId'))

      // ── writes ──────────────────────────────────────────────────────────
      tx.update(billRef, {
        paid: true,
        paidAt: FieldValue.serverTimestamp(),
        tipHuf,
        paymentCurrency: currency,
        paidAmountMinor,
        eurRateHuf,
      })

      if (allPaid && !unbilledRemains) {
        tx.update(firestore.doc(`orders/${orderId}`), {
          status: 'closed',
          updatedAt: FieldValue.serverTimestamp(),
        })
        tx.update(firestore.doc(`tables/${tableId}`), { status: 'free' })
      }
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logger.error('settleBill: unexpected failure', { billId, uid: caller.uid, err })
    throw new HttpsError('internal', 'Ismeretlen hiba történt')
  }

  return { success: true }
})
