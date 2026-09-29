import { collection, limit, orderBy, query, Timestamp, where } from 'firebase/firestore'
import { useMemo } from 'react'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { billConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

/** Hard ceiling on one subscription, so a busy venue cannot stream a whole year. */
export const PAID_BILLS_LIMIT = 500

/**
 * Settled bills from `sinceMs` onwards, newest first.
 *
 * Ordered and bounded by `paidAt`, not `createdAt`: a bill opened yesterday and
 * settled today belongs to today's revenue. Backed by the bills
 * (paid ASC, paidAt DESC) composite index.
 */
export function useRecentPaidBills(sinceMs: number) {
  const paidBillsQuery = useMemo(
    () =>
      query(
        collection(db, 'bills').withConverter(billConverter),
        where('paid', '==', true),
        where('paidAt', '>=', Timestamp.fromMillis(sinceMs)),
        orderBy('paidAt', 'desc'),
        limit(PAID_BILLS_LIMIT),
      ),
    [sinceMs],
  )
  const { data: bills, loading, error } = useFirestoreCollection(paidBillsQuery)
  return { bills, loading, error }
}
