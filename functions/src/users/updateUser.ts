import * as admin from 'firebase-admin'
import * as logger from 'firebase-functions/logger'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'
import { RoleSchema } from '../shared'
import { assertNotLastAdmin } from './guards'

const UpdateUserInput = z.object({
  uid: z.string().min(1),
  displayName: z.string().min(1).max(100),
  role: RoleSchema,
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
})

export const updateUser = onCall(async (request) => {
  const caller = requireRole(request, ['admin'])

  const parsed = UpdateUserInput.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { uid, displayName, role, email, password } = parsed.data

  const previousRole = RoleSchema.safeParse(
    (await admin.auth().getUser(uid)).customClaims?.['role'],
  )
  const roleChanged = !previousRole.success || previousRole.data !== role

  if (roleChanged) {
    // Renaming or repasswording yourself is fine; changing your own role is
    // not. deleteUser and deactivateUser have always blocked self-operations,
    // but an admin could still demote themselves to waiter here.
    if (uid === caller.uid) {
      throw new HttpsError('failed-precondition', 'Saját szerepkörödet nem módosíthatod')
    }
    if (previousRole.success && previousRole.data === 'admin') {
      await assertNotLastAdmin(uid)
    }
  }

  const authUpdate: admin.auth.UpdateRequest = { displayName }
  if (email) authUpdate.email = email
  if (password) authUpdate.password = password

  const firestoreUpdate: Record<string, string> = { displayName, role }
  if (email) firestoreUpdate.email = email

  // Sequenced, not Promise.all: the claim is the authority firestore.rules
  // reads and the doc is what the admin UI shows, so a partial failure used
  // to leave the two disagreeing about who is an admin — silently. The claim
  // goes first and is restored if the document write fails, which keeps the
  // authoritative copy no more permissive than the visible one.
  await admin.auth().updateUser(uid, authUpdate)

  try {
    await admin.auth().setCustomUserClaims(uid, { role })
    // set(merge) rather than update(): a missing /users doc would otherwise
    // fail with an opaque `internal` instead of being repaired.
    await admin.firestore().collection('users').doc(uid).set(firestoreUpdate, { merge: true })
  } catch (err) {
    logger.error('updateUser: rolling back role claim', { uid, err })
    if (previousRole.success) {
      await admin
        .auth()
        .setCustomUserClaims(uid, { role: previousRole.data })
        .catch((rollbackErr) =>
          logger.error('updateUser: claim rollback failed, claim/doc may disagree', {
            uid,
            rollbackErr,
          }),
        )
    }
    throw new HttpsError('internal', 'Felhasználó módosítása sikertelen')
  }

  // A new claim only reaches the client on its next token refresh, so a
  // demoted user would keep the old role for up to an hour. Revoking forces
  // that refresh to fail: the client must sign in again and picks up the new
  // claim. Only on an actual role change — revoking on a rename would sign
  // people out for nothing.
  if (roleChanged) {
    await admin.auth().revokeRefreshTokens(uid)
  }

  return { success: true }
})
