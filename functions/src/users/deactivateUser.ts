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

  return { success: true }
})
