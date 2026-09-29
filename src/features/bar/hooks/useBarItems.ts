import {
  collection,
  collectionGroup,
  onSnapshot,
  orderBy,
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
  const [error, setError] = useState<Error | null>(null)
  // Optimistic overlay: keyed by `${orderId}-${itemId}`, stores the desired
  // status before the server confirms it. Applied on top of rawItems so the
  // filtered columns (newItems / inProgressItems / readyItems) reflect the
  // user's action immediately. Entries are cleared once onSnapshot confirms
  // the server has caught up to the optimistic value (see reconcile effect).
  const [optimistic, setOptimistic] = useState<Record<string, OrderItem['status']>>({})

  useEffect(() => {
    // Oldest first: the bartender works the queue in the order it arrived.
    // Backed by the status ASC + createdAt ASC composite index.
    const q = query(
      collectionGroup(db, 'items').withConverter(orderItemConverter),
      where('status', 'in', ['new', 'in_progress', 'ready']),
      orderBy('createdAt', 'asc'),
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
        setError(null)
      },
      (err) => {
        console.error('[useBarItems] items snapshot error:', err)
        // Without this the board sat on "Betöltés…" forever instead of saying
        // anything went wrong.
        setLoading(false)
        setError(err)
      },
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
      (err) => {
        console.error('[useBarItems] orders snapshot error:', err)
        setError(err)
      },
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
      (err) => {
        console.error('[useBarItems] tables snapshot error:', err)
        setError(err)
      },
    )
  }, [])

  // When the server snapshot catches up to an optimistic value, clear that
  // overlay entry so we don't hold stale overrides indefinitely.
  useEffect(() => {
    if (Object.keys(optimistic).length === 0) return
    setOptimistic((prev) => {
      const next = { ...prev }
      let changed = false
      for (const item of rawItems) {
        const key = `${item.orderId}-${item.id}`
        if (next[key] !== undefined && item.status === next[key]) {
          delete next[key]
          changed = true
        }
      }
      return changed ? next : prev
    })
    // optimistic intentionally omitted: we only want rawItems changes to trigger
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawItems])

  const items = useMemo<BarItem[]>(
    () =>
      rawItems.map((item) => {
        const key = `${item.orderId}-${item.id}`
        return {
          ...item,
          status: optimistic[key] ?? item.status,
          tableNumber:
            tableNumberMap[orderTableMap[item.orderId] ?? ''] ?? 0,
        }
      }),
    [rawItems, optimistic, orderTableMap, tableNumberMap],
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

  // Immediately apply a desired status for an item before the server confirms it.
  // Call this before the async operation so the card moves at click time.
  function setItemStatusOptimistic(
    orderId: string,
    itemId: string,
    status: OrderItem['status'],
  ) {
    setOptimistic((prev) => ({ ...prev, [`${orderId}-${itemId}`]: status }))
  }

  // Revert an optimistic status (e.g., when the Cloud Function returns an error).
  function clearItemStatusOptimistic(orderId: string, itemId: string) {
    setOptimistic((prev) => {
      const next = { ...prev }
      delete next[`${orderId}-${itemId}`]
      return next
    })
  }

  return {
    newItems,
    inProgressItems,
    readyItems,
    loading,
    error,
    setItemStatusOptimistic,
    clearItemStatusOptimistic,
  }
}
