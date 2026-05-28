import { useEffect, useState } from 'react'
import { onSnapshot, type Query } from 'firebase/firestore'

interface CollectionState<T> {
  data: T[]
  loading: boolean
  error: Error | null
}

// The `query` argument must be stable across renders (defined at module scope or memoized
// with useMemo). Unstable query references will cause resubscription on every render.
export function useFirestoreCollection<T>(query: Query<T>): CollectionState<T> {
  const [state, setState] = useState<CollectionState<T>>({
    data: [],
    loading: true,
    error: null,
  })

  useEffect(() => {
    setState((s) => ({ ...s, loading: true }))
    return onSnapshot(
      query,
      (snap) =>
        setState({
          data: snap.docs.map((d) => d.data()),
          loading: false,
          error: null,
        }),
      (error) => setState((s) => ({ ...s, loading: false, error })),
    )
    // query must be a stable reference; callers must memoize if building query inline
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  return state
}
