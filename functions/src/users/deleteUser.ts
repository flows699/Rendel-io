import * as admin from 'firebase-admin'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'

const DeleteUserInput = z.object({
  uid: z.string().min(1),
})

export const deleteUser = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Bejelentkezés szükséges')
  }
  if (request.auth.token['role'] !== 'admin') {
    throw new HttpsError('permission-denied', 'Csak adminisztrátor hívhatja meg')
  }

  const parsed = DeleteUserInput.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { uid } = parsed.data

  if (uid === request.auth.uid) {
    throw new HttpsError('failed-precondition', 'Saját fiókot nem lehet törölni')
  }

  await Promise.all([
    admin.auth().deleteUser(uid),
    admin.firestore().collection('users').doc(uid).delete(),
  ])

  return { success: true }
})
