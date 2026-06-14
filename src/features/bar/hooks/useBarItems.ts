import {
  collection,
  collectionGroup,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import {
  orderConverter,
  orderItemConverter,
  tableConverter,
} from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { OrderItem } from '@shared/types/firestore'

export type BarItem = OrderItem & {
  orderId: string
  tableNumber: number
}

type RawItem = OrderItem & { orderId: string }

export function useBarItems() {
  const [rawItems, setRawItems] = useState<RawItem[]>([])
  const [orderTableMap, setOrderTableMap] = useState<Record<string, string>>({})
  const [tableNumberMap, setTableNumberMap] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const q = query(
      collectionGroup(db, 'items').withConverter(orderItemConverter),
      where('status', 'in', ['new', 'in_progress', 'ready']),
    )
    return onSnapshot(
      q,
      (snap) => {
        setRawItems(
          snap.docs.map((d) => ({
            ...d.data(),
            orderId: d.ref.parent.parent!.id,
          })),
        )
        setLoading(false)
      },
      (err) => console.error('[useBarItems] items snapshot error:', err),
    )
  }, [])

  useEffect(() => {
    const q = query(
      collection(db, 'orders').withConverter(orderConverter),
      where('status', '==', 'open'),
    )
    return onSnapshot(
      q,
      (snap) => {
        const map: Record<string, string> = {}
        snap.docs.forEach((d) => {
          map[d.id] = d.data().tableId
        })
        setOrderTableMap(map)
      },
      (err) => console.error('[useBarItems] orders snapshot error:', err),
    )
  }, [])

  useEffect(() => {
    const q = query(collection(db, 'tables').withConverter(tableConverter))
    return onSnapshot(
      q,
      (snap) => {
        const map: Record<string, number> = {}
        snap.docs.forEach((d) => {
          map[d.id] = d.data().number
        })
        setTableNumberMap(map)
      },
      (err) => console.error('[useBarItems] tables snapshot error:', err),
    )
  }, [])

  const items = useMemo<BarItem[]>(
    () =>
      rawItems.map((item) => ({
        ...item,
        tableNumber:
          tableNumberMap[orderTableMap[item.orderId] ?? ''] ?? 0,
      })),
    [rawItems, orderTableMap, tableNumberMap],
  )

  const newItems = useMemo(
    () => items.filter((i) => i.status === 'new'),
    [items],
  )
  const inProgressItems = useMemo(
    () => items.filter((i) => i.status === 'in_progress'),
    [items],
  )
  const readyItems = useMemo(
    () => items.filter((i) => i.status === 'ready'),
    [items],
  )

  // Optimistic update: called immediately after completeOrderItem succeeds so the
  // UI moves the card to the "Kész" column without waiting for onSnapshot to fire.
  // The snapshot will overwrite this with the authoritative server state when it arrives.
  function markItemReady(orderId: string, itemId: string) {
    setRawItems((prev) =>
      prev.map((item) =>
        item.orderId === orderId && item.id === itemId
          ? { ...item, status: 'ready' as const }
          : item,
      ),
    )
  }

  return { newItems, inProgressItems, readyItems, loading, markItemReady }
}
