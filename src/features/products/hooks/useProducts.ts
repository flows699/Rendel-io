import { collection, query, where } from 'firebase/firestore'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { productConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

const productsQuery = query(
  collection(db, 'products').withConverter(productConverter),
  where('active', '==', true),
)

export function useProducts() {
  const { data: products, loading, error } = useFirestoreCollection(productsQuery)
  return { products, loading, error }
}
