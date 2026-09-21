import * as admin from 'firebase-admin'
import * as logger from 'firebase-functions/logger'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'
import { RoleSchema } from '../shared'
import { assertNotLastAdmin, assertNotSelf } from './guards'

const DeleteUserInput = z.object({
  uid: z.string().min(1),
})

export const deleteUser = onCall(async (request) => {
  const caller = requireRole(request, ['admin'])

  const parsed = DeleteUserInput.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { uid } = parsed.data

  assertNotSelf(uid, caller.uid, 'törölni')

  const targetRole = RoleSchema.safeParse(
    (await admin.auth().getUser(uid)).customClaims?.['role'],
  )
  if (targetRole.success && targetRole.data === 'admin') {
    await assertNotLastAdmin(uid)
  }

  // Authority first: deleting the Auth account is what actually ends access.
  // If the document delete then fails the row is stale in the admin list —
  // visible and fixable — whereas the reverse order would leave a live
  // account that no admin screen shows any more.
  await admin.auth().deleteUser(uid)
  try {
    await admin.firestore().collection('users').doc(uid).delete()
  } catch (err) {
    logger.error('deleteUser: auth account deleted, /users doc left behind', { uid, err })
    throw new HttpsError('internal', 'A felhasználó törölve, de az adatlapja megmaradt')
  }

  return { success: true }
})
