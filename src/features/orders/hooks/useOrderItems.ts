import { collection, orderBy, query } from 'firebase/firestore'
import { useMemo } from 'react'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { orderItemConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

export function useOrderItems(orderId: string | null) {
  const itemsQuery = useMemo(
    () =>
      orderId
        ? query(
            collection(db, 'orders', orderId, 'items').withConverter(orderItemConverter),
            orderBy('createdAt', 'asc'),
          )
        : null,
    [orderId],
  )
  const { data: items, loading, error } = useFirestoreCollection(itemsQuery)
  return { items, loading, error }
}
