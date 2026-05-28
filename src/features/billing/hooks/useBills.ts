import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { billConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Bill } from '@shared/types/firestore'

export function useBills(orderId: string | null) {
  const [bills, setBills] = useState<Bill[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!orderId) {
      setBills([])
      setLoading(false)
      return
    }
    const q = query(
      collection(db, 'bills').withConverter(billConverter),
      where('orderId', '==', orderId),
    )
    const unsub = onSnapshot(q, (snap) => {
      setBills(snap.docs.map((d) => d.data()))
      setLoading(false)
    })
    return unsub
  }, [orderId])

  return { bills, loading }
}
