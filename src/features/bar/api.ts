import { doc, updateDoc } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '@/lib/firebase/init'

export function moveItemToInProgress(orderId: string, itemId: string) {
  return updateDoc(doc(db, 'orders', orderId, 'items', itemId), {
    status: 'in_progress',
  })
}

/** Puts a started item back in the queue (picked up by mistake, or paused). */
export function moveItemToNew(orderId: string, itemId: string) {
  return updateDoc(doc(db, 'orders', orderId, 'items', itemId), {
    status: 'new',
  })
}

interface CompleteOrderItemInput {
  orderId: string
  itemId: string
}

interface CompleteOrderItemResult {
  success: boolean
}

export const completeOrderItemFn = httpsCallable<
  CompleteOrderItemInput,
  CompleteOrderItemResult
>(functions, 'completeOrderItem')
