import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { orderItemConverter, tableConverter } from '@/lib/firebase/converters'
import { db, functions } from '@/lib/firebase/init'
import type { Product } from '@shared/types/firestore'

const openOrderFn = httpsCallable<{ tableId: string }, { orderId: string }>(
  functions,
  'openOrder',
)

/**
 * Returns the table's open order, creating one if there is none.
 *
 * Server-side: the "does this table already have an open order?" query has to
 * run inside the transaction that creates one, and the client SDK cannot run
 * a query inside a transaction. The old getDocs-then-addDoc pair let two
 * waiters tapping the same table at the same moment create two open orders.
 */
export async function openOrderForTable(tableId: string): Promise<string> {
  const result = await openOrderFn({ tableId })
  return result.data.orderId
}

/**
 * Adds an item and seats the table in one transaction — the first item is what
 * makes a table occupied, not opening the order page.
 */
export function addOrderItem(
  orderId: string,
  tableId: string,
  product: Product,
  quantity: number,
) {
  const itemRef = doc(
    collection(db, 'orders', orderId, 'items'),
  ).withConverter(orderItemConverter)
  const tableRef = doc(db, 'tables', tableId).withConverter(tableConverter)

  return runTransaction(db, async (tx) => {
    // All reads before writes (Firestore transaction rule).
    const tableSnap = await tx.get(tableRef)

    tx.set(itemRef, {
      id: itemRef.id,
      productId: product.id,
      productNameSnapshot: product.name,
      priceHufSnapshot: product.priceHuf,
      quantity,
      status: 'new',
      createdAt: serverTimestamp() as never,
      completedAt: null,
    })

    // Only write the status when it actually changes: firestore.rules lets a
    // waiter touch nothing but `status` on a table, and a no-op write would
    // still burn a document write on every added item.
    if (tableSnap.data()?.status !== 'occupied') {
      tx.update(doc(db, 'tables', tableId), { status: 'occupied' })
    }
  })
}

/** Cancels an order. Only used for an order that never received an item. */
export function cancelOrder(orderId: string) {
  return updateDoc(doc(db, 'orders', orderId), {
    status: 'cancelled',
    updatedAt: serverTimestamp(),
  })
}

export function updateOrderItemQuantity(
  orderId: string,
  itemId: string,
  quantity: number,
) {
  return updateDoc(doc(db, 'orders', orderId, 'items', itemId), { quantity })
}

export function cancelOrderItem(orderId: string, itemId: string) {
  return updateDoc(doc(db, 'orders', orderId, 'items', itemId), {
    status: 'cancelled',
  })
}

export function serveOrderItem(orderId: string, itemId: string) {
  return updateDoc(doc(db, 'orders', orderId, 'items', itemId), {
    status: 'served',
  })
}
