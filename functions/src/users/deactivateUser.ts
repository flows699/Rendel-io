import * as admin from 'firebase-admin'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'

const DeactivateUserInput = z.object({
  uid: z.string().min(1),
})

export const deactivateUser = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Bejelentkezés szükséges')
  }
  if (request.auth.token['role'] !== 'admin') {
    throw new HttpsError('permission-denied', 'Csak adminisztrátor hívhatja meg')
  }

  const parsed = DeactivateUserInput.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { uid } = parsed.data

  if (uid === request.auth.uid) {
    throw new HttpsError('failed-precondition', 'Saját fiókot nem lehet deaktiválni')
  }

  await Promise.all([
    admin.auth().updateUser(uid, { disabled: true }),
    admin.firestore().collection('users').doc(uid).update({ active: false }),
  ])

  // Disabling blocks new sign-ins but leaves any already-issued ID token
  // usable until it expires. Revoking the refresh token means the client
  // cannot mint a replacement, so the session ends at the next refresh
  // instead of lasting as long as the user keeps the tab open.
  await admin.auth().revokeRefreshTokens(uid)

  return { success: true }
})
