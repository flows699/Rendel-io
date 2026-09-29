import { collection, orderBy, query, where } from 'firebase/firestore'
import { useMemo } from 'react'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { billConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

export function useBills(orderId: string | null) {
  // Ordered by createdAt so the "1. számla / 2. számla" labels in BillingDialog
  // follow creation order; without it they followed doc-id order and could
  // renumber themselves mid-split.
  const billsQuery = useMemo(
    () =>
      orderId
        ? query(
            collection(db, 'bills').withConverter(billConverter),
            where('orderId', '==', orderId),
            orderBy('createdAt', 'asc'),
          )
        : null,
    [orderId],
  )
  const { data: bills, loading, error } = useFirestoreCollection(billsQuery)
  return { bills, loading, error }
}
