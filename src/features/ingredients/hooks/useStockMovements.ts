import { collection, limit, orderBy, query, where } from 'firebase/firestore'
import { useMemo } from 'react'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'
import { stockMovementConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'

/** How far back the history dialog looks. Bounded on purpose — an unbounded
 *  live query is exactly the bug the bills page had. */
const HISTORY_LIMIT = 50

export function useStockMovements(ingredientId: string | undefined) {
  // Memoized per id: useFirestoreCollection resubscribes on every new reference.
  const q = useMemo(
    () =>
      ingredientId
        ? query(
            collection(db, 'stockMovements').withConverter(stockMovementConverter),
            where('ingredientId', '==', ingredientId),
            orderBy('createdAt', 'desc'),
            limit(HISTORY_LIMIT),
          )
        : null,
    [ingredientId],
  )
  const { data: movements, loading, error } = useFirestoreCollection(q)
  return { movements, loading, error, limit: HISTORY_LIMIT }
}
