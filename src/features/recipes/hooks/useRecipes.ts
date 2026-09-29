import { collection } from 'firebase/firestore'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { recipeConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

const recipesQuery = collection(db, 'recipes').withConverter(recipeConverter)

export function useRecipes() {
  const { data: recipes, loading, error } = useFirestoreCollection(recipesQuery)
  return { recipes, loading, error }
}
