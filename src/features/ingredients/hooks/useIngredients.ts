import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { ingredientConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Ingredient } from '@shared/types/firestore'

export function useIngredients() {
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const q = query(
      collection(db, 'ingredients').withConverter(ingredientConverter),
      where('active', '==', true),
    )
    const unsub = onSnapshot(q, (snap) => {
      setIngredients(snap.docs.map((d) => d.data()))
      setLoading(false)
    })
    return unsub
  }, [])

  return { ingredients, loading }
}
