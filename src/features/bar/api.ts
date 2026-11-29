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

interface ReverseOrderItemInput {
  orderId: string
  itemId: string
  /** 'new' puts the card back in the queue for a remake; 'cancelled' means it is never billed. */
  target: 'new' | 'cancelled'
  /** 'restock' when nothing was poured; 'waste' when the drink was made and lost. */
  stock: 'restock' | 'waste'
}

/**
 * Gives back the stock a completed item took. A callable, not an updateDoc:
 * the amount to return is read from the item's own ledger rows inside the
 * transaction, which the client SDK cannot do — and a client-reachable
 * ready → new transition would let an item be completed twice on one
 * deduction.
 */
export const reverseOrderItemFn = httpsCallable<ReverseOrderItemInput, { success: boolean }>(
  functions,
  'reverseOrderItem',
)
