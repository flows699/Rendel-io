import * as admin from 'firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import * as logger from 'firebase-functions/logger'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'
import { RoleSchema } from '../shared'

const CreateUserInput = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  displayName: z.string().min(1).max(100),
  role: RoleSchema,
})

export const createUser = onCall(async (request) => {
  requireRole(request, ['admin'])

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

  // Three systems have to agree for a user to exist: the Auth account, the
  // role claim, and the /users document. A partial failure used to leave an
  // account that can sign in with no role and no presence in the admin UI —
  // invisible, so not even deletable. Compensate by removing the account.
  try {
    await admin.auth().setCustomUserClaims(userRecord.uid, { role })
    await admin.firestore().collection('users').doc(userRecord.uid).set({
      uid: userRecord.uid,
      email,
      displayName,
      role,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
    })
  } catch (err) {
    logger.error('createUser: rolling back partially created user', {
      uid: userRecord.uid,
      err,
    })
    await admin
      .auth()
      .deleteUser(userRecord.uid)
      .catch((cleanupErr) =>
        logger.error('createUser: rollback failed, orphaned auth account', {
          uid: userRecord.uid,
          cleanupErr,
        }),
      )
    throw new HttpsError('internal', 'Felhasználó létrehozása sikertelen')
  }

  return { uid: userRecord.uid }
})
