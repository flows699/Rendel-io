import { collection, limit, query, where } from 'firebase/firestore'
import { useMemo } from 'react'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { orderConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

export function useActiveOrder(tableId: string) {
  const ordersQuery = useMemo(
    () =>
      query(
        collection(db, 'orders').withConverter(orderConverter),
        where('tableId', '==', tableId),
        where('status', '==', 'open'),
        limit(1),
      ),
    [tableId],
  )
  const { data, loading, error } = useFirestoreCollection(ordersQuery)
  return { order: data[0] ?? null, loading, error }
}
