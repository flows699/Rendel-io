import * as admin from 'firebase-admin'
import { HttpsError } from 'firebase-functions/v2/https'

/** Blocks an admin from running a destructive user operation on themselves. */
export function assertNotSelf(targetUid: string, callerUid: string, action: string): void {
  if (targetUid === callerUid) {
    throw new HttpsError('failed-precondition', `Saját fiókot nem lehet ${action}`)
  }
}

/**
 * Blocks the operation when it would remove the venue's last admin.
 *
 * Without this the place can permanently lock itself out of user management:
 * demoting, deactivating or deleting the only admin leaves nobody who can
 * call these functions, and no client path exists to grant the role back.
 *
 * Counted from the /users documents rather than the Auth claims — listing
 * every Auth user to read their claims does not scale, and the two are kept
 * in step by updateUser. Only call this when the operation actually takes
 * the admin role away.
 */
export async function assertNotLastAdmin(targetUid: string): Promise<void> {
  const admins = await admin
    .firestore()
    .collection('users')
    .where('role', '==', 'admin')
    .where('active', '==', true)
    .get()

  const remaining = admins.docs.filter((doc) => doc.id !== targetUid)
  if (remaining.length === 0) {
    throw new HttpsError(
      'failed-precondition',
      'Ez az utolsó adminisztrátor — a művelet kizárná a helyet a felhasználókezelésből',
    )
  }
}
