import { useEffect, useState } from 'react'
import { onSnapshot, type DocumentReference } from 'firebase/firestore'

interface DocState<T> {
  data: T | null
  loading: boolean
  error: Error | null
}

// The `ref` argument must be stable across renders (defined at module scope or memoized
// with useMemo). Unstable references will cause resubscription on every render.
// Pass `null` when there is no document to watch yet: the hook then reports an empty,
// settled result instead of a load that never finishes.
export function useFirestoreDoc<T>(ref: DocumentReference<T> | null): DocState<T> {
  const [state, setState] = useState<DocState<T>>({
    data: null,
    loading: ref != null,
    error: null,
  })

  useEffect(() => {
    if (ref == null) {
      setState({ data: null, loading: false, error: null })
      return
    }
    setState((s) => ({ ...s, loading: true }))
    return onSnapshot(
      ref,
      (snap) =>
        setState({
          data: snap.exists() ? snap.data() : null,
          loading: false,
          error: null,
        }),
      (error) => setState((s) => ({ ...s, loading: false, error })),
    )
  }, [ref])

  return state
}
