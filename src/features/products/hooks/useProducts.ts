import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { productConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Product } from '@shared/types/firestore'

export function useProducts() {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const q = query(
      collection(db, 'products').withConverter(productConverter),
      where('active', '==', true),
    )
    const unsub = onSnapshot(q, (snap) => {
      setProducts(snap.docs.map((d) => d.data()))
      setLoading(false)
    })
    return unsub
  }, [])

  return { products, loading }
}
