import { doc, setDoc, updateDoc } from 'firebase/firestore'
import { productConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Product } from '@shared/types/firestore'

export function saveProduct(product: Product) {
  const ref = doc(db, 'products', product.id).withConverter(productConverter)
  return setDoc(ref, product)
}

export function softDeleteProduct(id: string) {
  return updateDoc(doc(db, 'products', id), { active: false })
}
