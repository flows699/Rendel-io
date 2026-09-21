/**
 * Integration tests for session revocation on the user-management callables.
 * Requires Firebase emulators: firebase emulators:exec --only auth,firestore,functions "npm run test:integration"
 *
 * A role lives in a custom claim, and a claim only reaches the client on its
 * next token refresh. Deactivating or demoting someone must therefore also
 * revoke their refresh token, otherwise the old role outlives the change.
 */
import { initializeApp, getApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as admin from 'firebase-admin'

const PROJECT_ID = 'demo-rendel-io'
const SUBJECT_UID = 'revocation-subject'

let adminApp: admin.app.App

function initAdmin() {
  const existing = admin.apps.find((a) => a?.name === 'revocation-test')
  if (existing) {
    adminApp = existing
  } else {
    adminApp = admin.initializeApp({ projectId: PROJECT_ID }, 'revocation-test')
  }
}

function adminAuth() { return adminApp.auth() }
function adminFirestore() { return adminApp.firestore() }

let clientApp: ReturnType<typeof initializeApp>

beforeAll(() => {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = '127.0.0.1:9099'
  initAdmin()

  try {
    clientApp = getApp('revocation-client')
  } catch {
    clientApp = initializeApp({ projectId: PROJECT_ID, apiKey: 'fake-api-key' }, 'revocation-client')
  }

  const auth = getAuth(clientApp)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const db = getFirestore(clientApp)
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  const functions = getFunctions(clientApp, 'us-central1')
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)
})

afterAll(async () => {
  await adminApp.delete()
})

async function signInAsAdmin() {
  const token = await adminAuth().createCustomToken('revocation-caller-admin', { role: 'admin' })
  await signInWithCustomToken(getAuth(clientApp), token)
}

/** Seeds the user the tests act on, as an active waiter with no revocation yet. */
async function seedSubject() {
  try {
    await adminAuth().deleteUser(SUBJECT_UID)
  } catch {
    // not there yet
  }
  await adminAuth().createUser({
    uid: SUBJECT_UID,
    email: 'revocation-subject@example.com',
    password: 'password123',
    displayName: 'Teszt Pincér',
  })
  await adminAuth().setCustomUserClaims(SUBJECT_UID, { role: 'waiter' })
  await adminFirestore().collection('users').doc(SUBJECT_UID).set({
    displayName: 'Teszt Pincér',
    email: 'revocation-subject@example.com',
    role: 'waiter',
    active: true,
  })
}

/** Milliseconds; the account's creation time until its tokens are revoked. */
async function revokedAt(uid: string): Promise<number> {
  const user = await adminAuth().getUser(uid)
  return Date.parse(user.tokensValidAfterTime ?? '1970-01-01T00:00:00Z')
}

/**
 * `tokensValidAfterTime` is truncated to whole seconds, so a revocation in the
 * same second as the account's creation is indistinguishable from none at all.
 * Waiting past the boundary makes the assertions deterministic rather than
 * dependent on where in the second the test happened to start.
 */
const SECOND_BOUNDARY_MS = 1100
const passSecondBoundary = () =>
  new Promise((resolve) => setTimeout(resolve, SECOND_BOUNDARY_MS))

beforeEach(async () => {
  await seedSubject()
  await signInAsAdmin()
  await passSecondBoundary()
})

describe('session revocation', () => {
  const functions = () => getFunctions(getApp('revocation-client'), 'us-central1')

  it('deactivateUser revokes the refresh token', async () => {
    const before = await revokedAt(SUBJECT_UID)

    await httpsCallable(functions(), 'deactivateUser')({ uid: SUBJECT_UID })

    const user = await adminAuth().getUser(SUBJECT_UID)
    expect(user.disabled).toBe(true)
    expect(await revokedAt(SUBJECT_UID)).toBeGreaterThan(before)
  })

  it('updateUser revokes when the role changes', async () => {
    const before = await revokedAt(SUBJECT_UID)

    await httpsCallable(functions(), 'updateUser')({
      uid: SUBJECT_UID,
      displayName: 'Teszt Pincér',
      role: 'admin',
    })

    const user = await adminAuth().getUser(SUBJECT_UID)
    expect(user.customClaims?.['role']).toBe('admin')
    expect(await revokedAt(SUBJECT_UID)).toBeGreaterThan(before)
  })

  it('updateUser does not revoke on a rename', async () => {
    // Signing everyone out because a typo in a name was fixed would be its own
    // kind of bug, so revocation is tied to the role, not to the write.
    const before = await revokedAt(SUBJECT_UID)

    await httpsCallable(functions(), 'updateUser')({
      uid: SUBJECT_UID,
      displayName: 'Teszt Pincér Jr.',
      role: 'waiter',
    })

    const user = await adminAuth().getUser(SUBJECT_UID)
    expect(user.displayName).toBe('Teszt Pincér Jr.')
    expect(await revokedAt(SUBJECT_UID)).toBe(before)
  })
})
