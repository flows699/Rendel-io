import { collection, orderBy, query, where } from 'firebase/firestore'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { billConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

// Unpaid bills only, so the subscription is naturally bounded by how many tables
// are open right now — unlike the old useAllBills, which streamed the whole
// collection and grew forever. Backed by the bills (paid, createdAt) index.
const openBillsQuery = query(
  collection(db, 'bills').withConverter(billConverter),
  where('paid', '==', false),
  orderBy('createdAt', 'desc'),
)

export function useOpenBills() {
  const { data: bills, loading, error } = useFirestoreCollection(openBillsQuery)
  return { bills, loading, error }
}
