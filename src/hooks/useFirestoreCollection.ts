import { useEffect, useState } from 'react'
import { onSnapshot, type Query } from 'firebase/firestore'

interface CollectionState<T> {
  data: T[]
  loading: boolean
  error: Error | null
}

const IDLE = { loading: false, error: null } as const

// The `query` argument must be stable across renders (defined at module scope or memoized
// with useMemo). Unstable query references will cause resubscription on every render.
// Pass `null` when there is nothing to subscribe to yet (e.g. no orderId): the hook then
// reports an empty, settled result instead of a load that never finishes.
export function useFirestoreCollection<T>(query: Query<T> | null): CollectionState<T> {
  const [state, setState] = useState<CollectionState<T>>({
    data: [],
    loading: query != null,
    error: null,
  })

  useEffect(() => {
    if (query == null) {
      setState({ data: [], ...IDLE })
      return
    }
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
  }, [query])

  return state
}
