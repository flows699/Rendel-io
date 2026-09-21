import { type DocumentSnapshot } from 'firebase-admin/firestore'
import * as logger from 'firebase-functions/logger'
import { HttpsError } from 'firebase-functions/v2/https'

/**
 * Parses a Firestore document with the schema `shared/` already defines for it.
 *
 * Everything a function reads is untrusted: an order item is written by any
 * waiter, an ingredient by any admin. Casting with `as` used to let a missing
 * `currentAmount` through as `undefined < needed === false`, pass the
 * sufficiency check, and land as `increment(NaN)` — corrupting the stock level
 * with no error anywhere. A parse turns that into a refusal.
 *
 * `{ id: snap.id, ...snap.data() }` is the same shape the client converters
 * build (src/lib/firebase/converters.ts), so one schema fits both sides.
 *
 * @param what Hungarian noun phrase naming the document, for the caller-facing
 *             message. The Zod issue list never leaves the server: it names
 *             fields and would leak the schema.
 */
export function parseDoc<T>(
  schema: { parse: (data: unknown) => T },
  snap: DocumentSnapshot,
  what: string,
): T {
  try {
    return schema.parse({ id: snap.id, ...snap.data() })
  } catch (err) {
    logger.error('malformed document', { path: snap.ref.path, err })
    throw new HttpsError('internal', `Sérült adat: ${what}`)
  }
}
