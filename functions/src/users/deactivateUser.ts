import * as admin from 'firebase-admin'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'
import { RoleSchema } from '../shared'
import { assertNotLastAdmin, assertNotSelf } from './guards'

const DeactivateUserInput = z.object({
  uid: z.string().min(1),
})

export const deactivateUser = onCall(async (request) => {
  const caller = requireRole(request, ['admin'])

  const parsed = DeactivateUserInput.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { uid } = parsed.data

  assertNotSelf(uid, caller.uid, 'deaktiválni')

  const targetRole = RoleSchema.safeParse(
    (await admin.auth().getUser(uid)).customClaims?.['role'],
  )
  if (targetRole.success && targetRole.data === 'admin') {
    await assertNotLastAdmin(uid)
  }

  // Authority first, same principle as deleteUser: disable the account, then
  // reflect it in the document the admin UI reads.
  await admin.auth().updateUser(uid, { disabled: true })
  await admin.firestore().collection('users').doc(uid).set({ active: false }, { merge: true })

  // Disabling blocks new sign-ins but leaves any already-issued ID token
  // usable until it expires. Revoking the refresh token means the client
  // cannot mint a replacement, so the session ends at the next refresh
  // instead of lasting as long as the user keeps the tab open.
  await admin.auth().revokeRefreshTokens(uid)

  return { success: true }
})
