import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { orderConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Order } from '@shared/types/firestore'

export function useActiveOrder(tableId: string) {
  const [order, setOrder] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const q = query(
      collection(db, 'orders').withConverter(orderConverter),
      where('tableId', '==', tableId),
      where('status', '==', 'open'),
      limit(1),
    )
    const unsub = onSnapshot(q, (snap) => {
      setOrder(snap.docs[0]?.data() ?? null)
      setLoading(false)
    })
    return unsub
  }, [tableId])

  return { order, loading }
}
