import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase/init'
import { SETTINGS_DOC_ID } from '@shared/types/firestore'

/** Admin-only (enforced by firestore.rules). Creates the doc on first save. */
export function saveEurRate(eurRateHuf: number) {
  return setDoc(
    doc(db, 'settings', SETTINGS_DOC_ID),
    { eurRateHuf, updatedAt: serverTimestamp() },
    { merge: true },
  )
}
