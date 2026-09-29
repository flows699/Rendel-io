import { collection, orderBy, query } from 'firebase/firestore'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { tableConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

// Module-level query is stable — satisfies useFirestoreCollection's stability requirement
const tablesQuery = query(
  collection(db, 'tables').withConverter(tableConverter),
  orderBy('number', 'asc'),
)

export function useTables() {
  const { data: tables, loading, error } = useFirestoreCollection(tablesQuery)
  return { tables, loading, error }
}
