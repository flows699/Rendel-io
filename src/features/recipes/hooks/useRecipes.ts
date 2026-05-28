import { collection, onSnapshot } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { recipeConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Recipe } from '@shared/types/firestore'

export function useRecipes() {
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const ref = collection(db, 'recipes').withConverter(recipeConverter)
    return onSnapshot(ref, (snap) => {
      setRecipes(snap.docs.map((d) => d.data()))
      setLoading(false)
    })
  }, [])

  return { recipes, loading }
}
