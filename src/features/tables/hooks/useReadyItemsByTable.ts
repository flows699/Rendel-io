import {
  collection,
  collectionGroup,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { orderConverter, orderItemConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

/**
 * Returns a map of tableId → count of ready OrderItems.
 * Used by the floor plan overlay to show which tables need service.
 *
 * Unlike the hooks that own a screen, this one only decorates one, so a failed
 * subscription is logged rather than surfaced: the counts fall back to zero and
 * the floor plan still renders from useTables, which does report its errors.
 */
export function useReadyItemsByTable(): Record<string, number> {
  const [readyOrdIds, setReadyOrdIds] = useState<string[]>([])
  const [orderTableMap, setOrderTableMap] = useState<Record<string, string>>({})

  // Subscribe to all ready items
  useEffect(() => {
    const q = query(
      collectionGroup(db, 'items').withConverter(orderItemConverter),
      where('status', '==', 'ready'),
    )
    return onSnapshot(
      q,
      (snap) => {
        setReadyOrdIds(
          snap.docs.map((d) => d.ref.parent.parent!.id),
        )
      },
      (err) => console.error('[useReadyItemsByTable] items snapshot error:', err),
    )
  }, [])

  // Subscribe to open orders to resolve orderId → tableId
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
      (err) => console.error('[useReadyItemsByTable] orders snapshot error:', err),
    )
  }, [])

  return useMemo(
    () => buildReadyCounts(readyOrdIds, orderTableMap),
    [readyOrdIds, orderTableMap],
  )
}

/**
 * Pure function extracted for unit testing.
 */
export function buildReadyCounts(
  ordIds: string[],
  orderTableMap: Record<string, string>,
): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const ordId of ordIds) {
    const tableId = orderTableMap[ordId]
    if (tableId) {
      counts[tableId] = (counts[tableId] ?? 0) + 1
    }
  }
  return counts
}
