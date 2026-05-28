import { deleteDoc, doc, setDoc } from 'firebase/firestore'
import { recipeConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Recipe } from '@shared/types/firestore'

// Recipe doc id equals productId (1:1 relationship — see docs/FIRESTORE_SCHEMA.md)
export function saveRecipe(recipe: Recipe) {
  const ref = doc(db, 'recipes', recipe.productId).withConverter(recipeConverter)
  return setDoc(ref, recipe)
}

export function deleteRecipe(productId: string) {
  return deleteDoc(doc(db, 'recipes', productId))
}
