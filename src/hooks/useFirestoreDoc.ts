import { useEffect, useState } from 'react'
import { onSnapshot, type DocumentReference } from 'firebase/firestore'

interface DocState<T> {
  data: T | null
  loading: boolean
  error: Error | null
}

// The `ref` argument must be stable across renders (defined at module scope or memoized
// with useMemo). Unstable references will cause resubscription on every render.
export function useFirestoreDoc<T>(ref: DocumentReference<T>): DocState<T> {
  const [state, setState] = useState<DocState<T>>({
    data: null,
    loading: true,
    error: null,
  })

  useEffect(() => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref])

  return state
}
