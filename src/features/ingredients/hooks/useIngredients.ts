import { collection, query, where } from 'firebase/firestore'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { ingredientConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

const ingredientsQuery = query(
  collection(db, 'ingredients').withConverter(ingredientConverter),
  where('active', '==', true),
)

export function useIngredients() {
  const { data: ingredients, loading, error } = useFirestoreCollection(ingredientsQuery)
  return { ingredients, loading, error }
}
