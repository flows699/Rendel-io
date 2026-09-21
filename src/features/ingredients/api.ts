import { doc, increment, setDoc, updateDoc } from 'firebase/firestore'
import { ingredientConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Ingredient } from '@shared/types/firestore'

/**
 * The fields an admin edits by hand. `currentAmount` is deliberately absent:
 * stock moves only through completeOrderItem (sale) and refillIngredient
 * (increment). A full-document write would carry the amount read when the
 * dialog opened, silently undoing every deduction made since.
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

export function refillIngredient(id: string, amount: number) {
  return updateDoc(doc(db, 'ingredients', id), { currentAmount: increment(amount) })
}
