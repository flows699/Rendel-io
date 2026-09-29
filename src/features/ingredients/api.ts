import { doc, setDoc, updateDoc } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { ingredientConverter } from '@/lib/firebase/converters'
import { db, functions } from '@/lib/firebase/init'
import type { AdminAdjustReason } from '@shared/lib/stock'
import type { Ingredient } from '@shared/types/firestore'

/**
 * The fields an admin edits by hand. `currentAmount` is deliberately absent —
 * and so is any client function that writes it. Stock moves only inside a
 * Cloud Function transaction that appends a /stockMovements row beside it:
 * `completeOrderItem` (sale), `adjustStock` (manual) and `reverseOrderItem`
 * (write-off or remake). firestore.rules denies the rest.
 *
 * A full-document write would also carry the amount read when the dialog
 * opened, silently undoing every deduction made since.
 */
export type IngredientDraft = Pick<
  Ingredient,
  'name' | 'baseUnit' | 'lowStockThreshold'
>

export function createIngredient(id: string, draft: IngredientDraft) {
  const ref = doc(db, 'ingredients', id).withConverter(ingredientConverter)
  return setDoc(ref, { id, active: true, currentAmount: 0, ...draft })
}

/** Patches only the edited fields — never the stock level. */
export function updateIngredient(id: string, draft: IngredientDraft) {
  return updateDoc(doc(db, 'ingredients', id), { ...draft })
}

export function softDeleteIngredient(id: string) {
  return updateDoc(doc(db, 'ingredients', id), { active: false })
}

export type AdjustStockParams = {
  ingredientId: string
  /** Signed, in the ingredient's baseUnit: positive tops up, negative removes. */
  delta: number
  reason: AdminAdjustReason
  note?: string
}

export const adjustStockFn = httpsCallable<AdjustStockParams, { balanceAfter: number }>(
  functions,
  'adjustStock',
)
