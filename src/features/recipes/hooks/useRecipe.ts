import { doc, onSnapshot } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { recipeConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Recipe } from '@shared/types/firestore'

export function useRecipe(productId: string | undefined) {
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!productId) {
      setRecipe(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const ref = doc(db, 'recipes', productId).withConverter(recipeConverter)
    return onSnapshot(ref, (snap) => {
      setRecipe(snap.exists() ? snap.data() : null)
      setLoading(false)
    })
  }, [productId])

  return { recipe, loading }
}
