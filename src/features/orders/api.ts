import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { orderConverter, orderItemConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Product } from '@shared/types/firestore'

export async function createOrder(tableId: string, waiterId: string): Promise<string> {
  const ref = collection(db, 'orders').withConverter(orderConverter)
  const snap = await addDoc(ref, {
    id: '',
    tableId,
    waiterId,
    status: 'open',
    createdAt: serverTimestamp() as never,
    updatedAt: serverTimestamp() as never,
    totalHuf: 0,
  })

  await updateDoc(doc(db, 'tables', tableId), { status: 'occupied' })

  return snap.id
}

export function addOrderItem(
  orderId: string,
  product: Product,
  quantity: number,
) {
  const ref = collection(db, 'orders', orderId, 'items').withConverter(
    orderItemConverter,
  )
  return addDoc(ref, {
    id: '',
    productId: product.id,
    productNameSnapshot: product.name,
    priceHufSnapshot: product.priceHuf,
    quantity,
    status: 'new',
    createdAt: serverTimestamp() as never,
    completedAt: null,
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
