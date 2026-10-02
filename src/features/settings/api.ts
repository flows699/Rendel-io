import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { settingsConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import { SETTINGS_DOC_ID } from '@shared/types/firestore'

/**
 * Admin-only (enforced by firestore.rules). Creates the doc on first save.
 *
 * Goes through settingsConverter so the rate is validated against SettingsSchema
 * before it leaves the client — `{ merge: true }` makes the converter parse with
 * the partial schema, which is what lets a two-field write past a schema whose
 * `id` and `eurRateHuf` are required.
 */
export function saveEurRate(eurRateHuf: number) {
  return setDoc(
    doc(db, 'settings', SETTINGS_DOC_ID).withConverter(settingsConverter),
    { eurRateHuf, updatedAt: serverTimestamp() },
    { merge: true },
  )
}
