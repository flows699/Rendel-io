import {
  collection,
  collectionGroup,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { orderConverter, orderItemConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import { computeItemsSince, type DashboardItem, type OpenOrder } from '../utils'

/**
 * Live data behind the dashboard's operational widgets: the open orders and every
 * order item since `dayStartMs` (or since the oldest open table, if that is earlier).
 * One item subscription feeds the bar queue, the running totals and the top list.
 */
export function useDashboardLive(dayStartMs: number) {
  const [orders, setOrders] = useState<OpenOrder[]>([])
  const [ordersLoaded, setOrdersLoaded] = useState(false)
  const [items, setItems] = useState<DashboardItem[]>([])
  const [itemsLoaded, setItemsLoaded] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    const q = query(
      collection(db, 'orders').withConverter(orderConverter),
      where('status', '==', 'open'),
    )
    return onSnapshot(
      q,
      (snap) => {
        setOrders(snap.docs.map((d) => d.data()))
        setOrdersLoaded(true)
        setError(null)
      },
      (err) => {
        console.error('[useDashboardLive] orders snapshot error:', err)
        // Both flags flip, not just this one: the item listener is gated on
        // ordersLoaded, so leaving it false would keep loading true forever.
        setOrdersLoaded(true)
        setItemsLoaded(true)
        setError(err)
      },
    )
  }, [])

  // A plain number, so the item listener only resubscribes when the bound really moves
  const since = useMemo(
    () => computeItemsSince(orders, new Date(dayStartMs)),
    [orders, dayStartMs],
  )

  useEffect(() => {
    // Wait for the open orders: subscribing from midnight first and then again
    // from the oldest open table would fetch the day's items twice.
    if (!ordersLoaded) return
    // Backed by the items.createdAt collection-group field override
    const q = query(
      collectionGroup(db, 'items').withConverter(orderItemConverter),
      where('createdAt', '>=', Timestamp.fromMillis(since)),
    )
    return onSnapshot(
      q,
      (snap) => {
        setItems(snap.docs.map((d) => ({ ...d.data(), orderId: d.ref.parent.parent!.id })))
        setItemsLoaded(true)
        setError(null)
      },
      (err) => {
        console.error('[useDashboardLive] items snapshot error:', err)
        setItemsLoaded(true)
        setError(err)
      },
    )
  }, [ordersLoaded, since])

  return { orders, items, loading: !ordersLoaded || !itemsLoaded, error }
}
