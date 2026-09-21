import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore'
import { orderConverter, orderItemConverter, tableConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Product } from '@shared/types/firestore'

/**
 * Returns the table's open order, creating one if there is none.
 *
 * Deliberately does NOT touch `Table.status`: a waiter who opens a table and
 * walks away without ordering must leave it free. The table is seated by
 * `addOrderItem` when the first item lands. Reusing an existing open order also
 * keeps a table from ever holding two of them — `useActiveOrder` takes limit(1)
 * and would pick between them arbitrarily.
 */
export async function openOrderForTable(
  tableId: string,
  waiterId: string,
): Promise<string> {
  const ordersCol = collection(db, 'orders').withConverter(orderConverter)
  const existing = await getDocs(
    query(
      ordersCol,
      where('tableId', '==', tableId),
      where('status', '==', 'open'),
      limit(1),
    ),
  )
  const openId = existing.docs[0]?.id
  if (openId) return openId

  const snap = await addDoc(ordersCol, {
    id: '',
    tableId,
    waiterId,
    status: 'open',
    createdAt: serverTimestamp() as never,
    updatedAt: serverTimestamp() as never,
  })
  return snap.id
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
