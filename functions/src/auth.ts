import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https'
import { RoleSchema, type Role } from './shared'

const ROLE_LABELS: Record<Role, string> = {
  admin: 'adminisztrátor',
  bartender: 'bárpultos',
  waiter: 'pincér',
}

/**
 * The role check every callable starts with, in one place.
 *
 * Authority comes from the custom claim, never from the /users document —
 * the claim is what firestore.rules reads, so anything else would give two
 * answers to the same question.
 */
export function requireRole(
  request: CallableRequest<unknown>,
  allowed: readonly Role[],
): { uid: string; role: Role } {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Bejelentkezés szükséges')
  }
  const parsed = RoleSchema.safeParse(request.auth.token['role'])
  if (!parsed.success || !allowed.includes(parsed.data)) {
    const labels = allowed.map((r) => ROLE_LABELS[r]).join(' vagy ')
    throw new HttpsError('permission-denied', `Csak ${labels} hívhatja meg`)
  }
  return { uid: request.auth.uid, role: parsed.data }
}
