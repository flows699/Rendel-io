import { doc, increment, setDoc, updateDoc } from 'firebase/firestore'
import { ingredientConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Ingredient } from '@shared/types/firestore'

export function saveIngredient(ingredient: Ingredient) {
  const ref = doc(db, 'ingredients', ingredient.id).withConverter(ingredientConverter)
  return setDoc(ref, ingredient)
}

export function softDeleteIngredient(id: string) {
  return updateDoc(doc(db, 'ingredients', id), { active: false })
}

export function refillIngredient(id: string, amount: number) {
  return updateDoc(doc(db, 'ingredients', id), { currentAmount: increment(amount) })
}
