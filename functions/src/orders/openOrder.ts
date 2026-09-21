import * as admin from 'firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import * as logger from 'firebase-functions/logger'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'

const OpenOrderInput = z.object({
  tableId: z.string().min(1),
})

/**
 * Returns the table's open order, creating one only if there is none.
 *
 * The client version was a check-then-act: getDocs, then addDoc, with no
 * transaction — two waiters tapping the same table at the same moment each
 * saw "no open order" and created one. `useActiveOrder` takes limit(1) and
 * would then pick between them arbitrarily, so half the table's items could
 * land on an order nobody is looking at.
 *
 * The fix needs the existence query *inside* the transaction, which only the
 * Admin SDK can do. See docs/DECISIONS.md (2026-09-21).
 *
 * Deliberately does NOT touch Table.status: a waiter who opens a table and
 * walks away without ordering must leave it free. The table is seated by
 * addOrderItem when the first item lands.
 */
export const openOrder = onCall(async (request) => {
  const caller = requireRole(request, ['waiter', 'admin'])

  const parsed = OpenOrderInput.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { tableId } = parsed.data

  const firestore = admin.firestore()

  try {
    return await firestore.runTransaction(async (tx) => {
      const tableRef = firestore.doc(`tables/${tableId}`)
      const tableSnap = await tx.get(tableRef)
      if (!tableSnap.exists) {
        throw new HttpsError('not-found', 'Az asztal nem található')
      }

      const existing = await tx.get(
        firestore
          .collection('orders')
          .where('tableId', '==', tableId)
          .where('status', '==', 'open')
          .limit(1),
      )
      const openId = existing.docs[0]?.id
      if (openId) {
        return { orderId: openId }
      }

      const orderRef = firestore.collection('orders').doc()
      tx.set(orderRef, {
        tableId,
        // Ownership comes from the caller's token, never from the payload.
        waiterId: caller.uid,
        status: 'open',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
      return { orderId: orderRef.id }
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logger.error('openOrder: unexpected failure', { tableId, uid: caller.uid, err })
    throw new HttpsError('internal', 'Ismeretlen hiba történt')
  }
})
