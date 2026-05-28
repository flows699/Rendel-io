import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { billConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Bill } from '@shared/types/firestore'

/** Subscribes to all bills across all orders, newest first. Admin-only view. */
export function useAllBills() {
  const [bills, setBills] = useState<Bill[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const q = query(
      collection(db, 'bills').withConverter(billConverter),
      orderBy('createdAt', 'desc'),
    )
    const unsub = onSnapshot(q, (snap) => {
      setBills(snap.docs.map((d) => d.data()))
      setLoading(false)
    })
    return unsub
  }, [])

  return { bills, loading }
}
