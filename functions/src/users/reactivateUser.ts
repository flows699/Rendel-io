import * as admin from 'firebase-admin'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'

const ReactivateUserInput = z.object({
  uid: z.string().min(1),
})

export const reactivateUser = onCall(async (request) => {
  requireRole(request, ['admin'])

  const parsed = ReactivateUserInput.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { uid } = parsed.data

  // The mirror image of deactivateUser: granting access comes last. If the
  // document write fails the account stays disabled, which is the safe side
  // of a half-finished reactivation.
  await admin.firestore().collection('users').doc(uid).set({ active: true }, { merge: true })
  await admin.auth().updateUser(uid, { disabled: false })

  return { success: true }
})
