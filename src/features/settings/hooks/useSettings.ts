import { doc } from 'firebase/firestore'
import { useFirestoreDoc } from '@/hooks/useFirestoreDoc'
import { settingsConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import { SETTINGS_DOC_ID } from '@shared/types/firestore'

// Module-scope ref: stable identity, as useFirestoreDoc requires.
const settingsRef = doc(db, 'settings', SETTINGS_DOC_ID).withConverter(settingsConverter)

export function useSettings() {
  const { data, loading, error } = useFirestoreDoc(settingsRef)
  return { settings: data, loading, error }
}
