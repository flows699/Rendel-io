import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { orderItemConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { OrderItem } from '@shared/types/firestore'

export function useOrderItems(orderId: string | null) {
  const [items, setItems] = useState<OrderItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!orderId) {
      setItems([])
      setLoading(false)
      return
    }
    const q = query(
      collection(db, 'orders', orderId, 'items').withConverter(orderItemConverter),
      orderBy('createdAt', 'asc'),
    )
    const unsub = onSnapshot(q, (snap) => {
      setItems(snap.docs.map((d) => d.data()))
      setLoading(false)
    })
    return unsub
  }, [orderId])

  return { items, loading }
}
