import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { tableConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Table } from '@shared/types/firestore'

export function useTables() {
  const [tables, setTables] = useState<Table[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const q = query(
      collection(db, 'tables').withConverter(tableConverter),
      orderBy('number', 'asc'),
    )
    const unsub = onSnapshot(q, (snap) => {
      setTables(snap.docs.map((d) => d.data()))
      setLoading(false)
    })
    return unsub
  }, [])

  return { tables, loading }
}
