import * as admin from 'firebase-admin'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'

const UpdateUserInput = z.object({
  uid: z.string().min(1),
  displayName: z.string().min(1).max(100),
  role: z.enum(['admin', 'bartender', 'waiter']),
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
})

export const updateUser = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Bejelentkezés szükséges')
  }
  if (request.auth.token['role'] !== 'admin') {
    throw new HttpsError('permission-denied', 'Csak adminisztrátor hívhatja meg')
  }

  const parsed = UpdateUserInput.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { uid, displayName, role, email, password } = parsed.data

  const authUpdate: admin.auth.UpdateRequest = { displayName }
  if (email) authUpdate.email = email
  if (password) authUpdate.password = password

  const firestoreUpdate: Record<string, string> = { displayName, role }
  if (email) firestoreUpdate.email = email

  const previousRole = (await admin.auth().getUser(uid)).customClaims?.['role']

  await Promise.all([
    admin.auth().updateUser(uid, authUpdate),
    admin.auth().setCustomUserClaims(uid, { role }),
    admin.firestore().collection('users').doc(uid).update(firestoreUpdate),
  ])

  // A new claim only reaches the client on its next token refresh, so a
  // demoted user would keep the old role for up to an hour. Revoking forces
  // that refresh to fail: the client must sign in again and picks up the new
  // claim. Only on an actual role change — revoking on a rename would sign
  // people out for nothing.
  if (previousRole !== role) {
    await admin.auth().revokeRefreshTokens(uid)
  }

  return { success: true }
})
