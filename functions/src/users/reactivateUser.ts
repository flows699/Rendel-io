import * as admin from 'firebase-admin'
import { onCall, HttpsError } from 'firebase-functions/v1/https'
import { z } from 'zod'

const ReactivateUserInput = z.object({
  uid: z.string().min(1),
})

export const reactivateUser = onCall(async (data, context) => {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Bejelentkezés szükséges')
  }
  if (context.auth.token['role'] !== 'admin') {
    throw new HttpsError('permission-denied', 'Csak adminisztrátor hívhatja meg')
  }

  const parsed = ReactivateUserInput.safeParse(data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { uid } = parsed.data

  await Promise.all([
    admin.auth().updateUser(uid, { disabled: false }),
    admin.firestore().collection('users').doc(uid).update({ active: true }),
  ])

  return { success: true }
})
