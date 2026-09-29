import { doc } from 'firebase/firestore'
import { useMemo } from 'react'
import { useFirestoreDoc } from '@/hooks/useFirestoreDoc'
import { recipeConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

export function useRecipe(productId: string | undefined) {
  // Memoized per productId: useFirestoreDoc resubscribes on every new reference.
  const ref = useMemo(
    () => (productId ? doc(db, 'recipes', productId).withConverter(recipeConverter) : null),
    [productId],
  )
  const { data: recipe, loading, error } = useFirestoreDoc(ref)
  return { recipe, loading, error }
}
