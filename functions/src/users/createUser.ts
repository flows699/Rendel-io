import * as admin from 'firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'

const CreateUserInput = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  displayName: z.string().min(1).max(100),
  role: z.enum(['admin', 'bartender', 'waiter']),
})

export const createUser = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Bejelentkezés szükséges')
  }
  if (request.auth.token['role'] !== 'admin') {
    throw new HttpsError('permission-denied', 'Csak adminisztrátor hívhatja meg')
  }

  const parsed = CreateUserInput.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { email, password, displayName, role } = parsed.data

  let userRecord: admin.auth.UserRecord
  try {
    userRecord = await admin.auth().createUser({ email, password, displayName })
  } catch (err: unknown) {
    const code = (err as { code?: string }).code
    if (code === 'auth/email-already-exists') {
      throw new HttpsError('already-exists', 'Ez az e-mail cím már foglalt')
    }
    throw new HttpsError('internal', 'Felhasználó létrehozása sikertelen')
  }

  await admin.auth().setCustomUserClaims(userRecord.uid, { role })
  await admin.firestore().collection('users').doc(userRecord.uid).set({
    uid: userRecord.uid,
    email,
    displayName,
    role,
    active: true,
    createdAt: FieldValue.serverTimestamp(),
  })

  return { uid: userRecord.uid }
})
