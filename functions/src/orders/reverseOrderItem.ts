import * as admin from 'firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import * as logger from 'firebase-functions/logger'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'
import { parseDoc } from '../parse'
import { IngredientSchema, OrderItemSchema, OrderSchema, StockMovementSchema } from '../shared'

const Input = z.object({
  orderId: z.string().min(1),
  itemId: z.string().min(1),
  /**
   * 'new' puts the card back in the queue (it broke, make it again); the remake
   * will deduct again. 'cancelled' means it will never be billed.
   */
  target: z.enum(['new', 'cancelled']),
})

/**
 * Gives back the stock a completed item took, and moves the item to 'new'
 * (remake) or 'cancelled' (write-off).
 *
 * **The quantity comes from the ledger, not from the recipe.** Inside the
 * transaction we query the item's own stockMovements and negate its 'sale'
 * rows. Three reasons:
 *
 * 1. Correctness. If the recipe was edited between the completion and the
 *    reversal, recomputing it returns the wrong amount and the ledger breaks
 *    silently. Negating the actual rows returns exactly what was taken, by
 *    construction.
 * 2. Idempotence for free. The same query finds an existing 'reversal' row, so
 *    a second call is refused without an extra flag field on the item.
 * 3. It is the third instance of the architecture argument the thesis already
 *    makes — the client SDK cannot run a query inside a transaction, the Admin
 *    SDK can. openOrder and settleBill exist for the same reason.
 *
 * A single-field equality needs no composite index; the reason is partitioned
 * in code.
 *
 * There is deliberately **no firestore.rules branch** for this: a client-
 * reachable ready → new transition would reopen the stock hole, letting a
 * bartender complete an item twice with only one deduction.
 */
export const reverseOrderItem = onCall(async (request) => {
  const caller = requireRole(request, ['bartender', 'admin'])

  const parsed = Input.safeParse(request.data)
  if (!parsed.success) {
    logger.warn('reverseOrderItem: invalid input', { issues: parsed.error.issues })
    throw new HttpsError('invalid-argument', 'Érvénytelen adat')
  }
  const { orderId, itemId, target } = parsed.data

  const firestore = admin.firestore()
  const movements = firestore.collection('stockMovements')

  try {
    await firestore.runTransaction(async (tx) => {
      const itemRef = firestore.doc(`orders/${orderId}/items/${itemId}`)
      const orderRef = firestore.doc(`orders/${orderId}`)

      const [itemSnap, orderSnap] = await Promise.all([tx.get(itemRef), tx.get(orderRef)])

      if (!itemSnap.exists) {
        throw new HttpsError('not-found', 'A tétel nem található')
      }
      if (!orderSnap.exists) {
        throw new HttpsError('not-found', 'A rendelés nem található')
      }

      const item = parseDoc(OrderItemSchema, itemSnap, 'a rendelési tétel')
      const order = parseDoc(OrderSchema, orderSnap, 'a rendelés')

      if (order.status !== 'open') {
        throw new HttpsError('failed-precondition', 'A rendelés már lezárult')
      }

      // 'ready' only: a 'served' item is already at the guest's table, and a
      // 'new' or 'in_progress' one never had a deduction to give back.
      if (item.status !== 'ready') {
        throw new HttpsError(
          'failed-precondition',
          'Csak kész, még ki nem szolgált tétel vezethető vissza',
        )
      }

      // Same invariant the rules and settleBill's BILL_TOTAL_MISMATCH protect:
      // a bill's total must never drift from the documents it references.
      if (item.billId) {
        throw new HttpsError('failed-precondition', 'A tétel már számlázva van')
      }

      const rowsSnap = await tx.get(movements.where('orderItemId', '==', itemId))
      const rows = rowsSnap.docs.map((d) => parseDoc(StockMovementSchema, d, 'egy készletmozgás'))

      if (rows.some((r) => r.reason === 'reversal')) {
        throw new HttpsError('failed-precondition', 'A tétel készlete már vissza lett vezetve')
      }

      const sales = rows.filter((r) => r.reason === 'sale')

      // A product without a recipe has no sale rows: the loop writes nothing
      // and the status still flips. No separate branch needed.
      const ingredientSnaps = await Promise.all(
        sales.map((row) => tx.get(firestore.doc(`ingredients/${row.ingredientId}`))),
      )

      sales.forEach((row, idx) => {
        const snap = ingredientSnaps[idx]!
        if (!snap.exists) {
          throw new HttpsError('failed-precondition', 'A mozgás ismeretlen alapanyagra hivatkozik', {
            ingredientId: row.ingredientId,
          })
        }
        // Re-read the level rather than trusting row.balanceAfter, which is
        // historical: other sales and refills have happened since.
        const ingredient = parseDoc(IngredientSchema, snap, 'egy alapanyag')
        const delta = -row.delta
        const balanceAfter = ingredient.currentAmount + delta

        tx.update(snap.ref, { currentAmount: balanceAfter })
        tx.create(movements.doc(), {
          ingredientId: row.ingredientId,
          delta,
          balanceAfter,
          reason: 'reversal',
          orderId,
          orderItemId: itemId,
          userId: caller.uid,
          createdAt: FieldValue.serverTimestamp(),
        })
      })

      // completedAt / completedBy stay: the ledger is the audit trail now, and
      // a remake overwrites them anyway.
      tx.update(itemRef, { status: target })
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logger.error('reverseOrderItem: unexpected failure', { orderId, itemId, target, err })
    throw new HttpsError('internal', 'Ismeretlen hiba történt')
  }

  return { success: true }
})
