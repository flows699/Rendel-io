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
  /** 'new' puts the card back in the queue for a remake; 'cancelled' means it will never be billed. */
  target: z.enum(['new', 'cancelled']),
  /**
   * 'restock' when the completion was a mistake and nothing was poured: the
   * ingredients are back on the shelf. 'waste' when the drink was made and
   * lost: the ingredients are gone, so the level must not move.
   */
  stock: z.enum(['restock', 'waste']),
})

/**
 * Undoes a completed item's sale, and moves the item to 'new' (remake) or
 * 'cancelled' (never billed). With stock: 'restock' the ingredients go back on
 * the shelf; with 'waste' each reversal row is paired with a 'waste' row of the
 * same size, so the level stays put but the ledger stops calling it a sale.
 *
 * **The quantity comes from the ledger, not from the recipe.** Inside the
 * transaction we query the item's own stockMovements and give back the
 * negative of their net delta per ingredient. Three reasons:
 *
 * 1. Correctness. If the recipe was edited between the completion and the
 *    reversal, recomputing it returns the wrong amount and the ledger breaks
 *    silently. Negating the actual rows returns exactly what was taken, by
 *    construction.
 * 2. Idempotence for free. The same query includes earlier 'reversal' rows, so
 *    once the net is zero a further call is refused without a flag field on
 *    the item — while a remade item (sale / reversal / sale) still owes one.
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
  const { orderId, itemId, target, stock } = parsed.data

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

      // Net per ingredient, not "any reversal row exists": a remade item has
      // sale / reversal / sale, and the second sale is still owed back. Waste
      // rows are left out: they record a loss, not a sale still to undo, and
      // counting them would make a later reversal give back the lost portion.
      const net = new Map<string, number>()
      for (const r of rows) {
        if (r.reason === 'waste') continue
        net.set(r.ingredientId, (net.get(r.ingredientId) ?? 0) + r.delta)
      }
      const owed = [...net].filter(([, sum]) => sum < 0)

      // A product without a recipe has no rows at all: nothing to give back,
      // the loop writes nothing and the status still flips.
      if (rows.length > 0 && owed.length === 0) {
        throw new HttpsError('failed-precondition', 'A tétel készlete már vissza lett vezetve')
      }

      const ingredientSnaps = await Promise.all(
        owed.map(([ingredientId]) => tx.get(firestore.doc(`ingredients/${ingredientId}`))),
      )

      owed.forEach(([ingredientId, sum], idx) => {
        const snap = ingredientSnaps[idx]!
        if (!snap.exists) {
          throw new HttpsError('failed-precondition', 'A mozgás ismeretlen alapanyagra hivatkozik', {
            ingredientId,
          })
        }
        // Re-read the level rather than trusting a row's balanceAfter, which is
        // historical: other sales and refills have happened since.
        const ingredient = parseDoc(IngredientSchema, snap, 'egy alapanyag')
        const delta = -sum
        const balanceAfter = ingredient.currentAmount + delta
        const row = {
          ingredientId,
          orderId,
          orderItemId: itemId,
          userId: caller.uid,
          createdAt: FieldValue.serverTimestamp(),
        }

        tx.create(movements.doc(), { ...row, delta, balanceAfter, reason: 'reversal' })
        if (stock === 'waste') {
          tx.create(movements.doc(), {
            ...row,
            delta: sum,
            balanceAfter: ingredient.currentAmount,
            reason: 'waste',
          })
        } else {
          tx.update(snap.ref, { currentAmount: balanceAfter })
        }
      })

      // completedAt / completedBy stay: the ledger is the audit trail now, and
      // a remake overwrites them anyway.
      tx.update(itemRef, { status: target })
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logger.error('reverseOrderItem: unexpected failure', { orderId, itemId, target, stock, err })
    throw new HttpsError('internal', 'Ismeretlen hiba történt')
  }

  return { success: true }
})
