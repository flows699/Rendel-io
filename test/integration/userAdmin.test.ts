/**
 * Integration tests for the user-management callables beyond createUser.
 *
 * Two things are under test that no unit test can reach:
 *
 *  - the role claim and the /users document stay in step. The claim is what
 *    firestore.rules reads; the document is what the admin UI shows. They
 *    used to be written with Promise.all, so a partial failure left the two
 *    disagreeing about who is an admin — silently.
 *  - the venue cannot lock itself out. Demoting, deactivating or deleting the
 *    last active admin leaves nobody able to call these functions, and there
 *    is no client path to grant the role back.
 *
 * Requires Firebase emulators:
 *   firebase emulators:exec --only auth,firestore,functions "npm run test:integration"
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as admin from 'firebase-admin'

const PROJECT_ID = 'demo-rendel-io'
const CALLER_UID = 'user-admin-caller'
const WAITER_UID = 'user-admin-waiter'
const SECOND_ADMIN_UID = 'user-admin-second'

let adminApp: admin.app.App

function initAdmin() {
  const existing = admin.apps.find((a) => a?.name === 'user-admin-test')
  adminApp = existing ?? admin.initializeApp({ projectId: PROJECT_ID }, 'user-admin-test')
}

function adminAuth() { return adminApp.auth() }
function adminDb() { return adminApp.firestore() }

const clientApp = initializeApp(
  { projectId: PROJECT_ID, apiKey: 'fake-api-key' },
  'user-admin-client',
)
const auth = getAuth(clientApp)
const db = getFirestore(clientApp)
const functions = getFunctions(clientApp, 'us-central1')

connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
connectFirestoreEmulator(db, '127.0.0.1', 8080)
connectFunctionsEmulator(functions, '127.0.0.1', 5001)

const call = (name: string, data: unknown) => httpsCallable(functions, name)(data)

/** Creates (or recreates) an auth user with a matching /users document. */
async function seedUser(
  uid: string,
  role: 'admin' | 'bartender' | 'waiter',
  active = true,
) {
  try {
    await adminAuth().deleteUser(uid)
  } catch {
    // not there yet
  }
  await adminAuth().createUser({
    uid,
    email: `${uid}@example.com`,
    password: 'password123',
    displayName: uid,
    disabled: !active,
  })
  await adminAuth().setCustomUserClaims(uid, { role })
  await adminDb().collection('users').doc(uid).set({
    uid, email: `${uid}@example.com`, displayName: uid, role, active,
  })
}

async function clearUsers() {
  const snap = await adminDb().collection('users').get()
  await Promise.all(snap.docs.map((d) => d.ref.delete()))
}

beforeAll(() => {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = '127.0.0.1:9099'
  initAdmin()
})

beforeEach(async () => {
  await clearUsers()
  await seedUser(CALLER_UID, 'admin')
  await seedUser(WAITER_UID, 'waiter')
  const token = await adminAuth().createCustomToken(CALLER_UID, { role: 'admin' })
  await signInWithCustomToken(auth, token)
})

afterAll(async () => {
  await adminApp.delete()
})

describe('updateUser', () => {
  it('moves the claim and the document together', async () => {
    await call('updateUser', { uid: WAITER_UID, displayName: 'Új Név', role: 'bartender' })

    const user = await adminAuth().getUser(WAITER_UID)
    const doc = await adminDb().doc(`users/${WAITER_UID}`).get()
    expect(user.customClaims?.['role']).toBe('bartender')
    expect(doc.get('role')).toBe('bartender')
    expect(user.displayName).toBe('Új Név')
    expect(doc.get('displayName')).toBe('Új Név')
  })

  it('repairs a missing /users document instead of failing opaquely', async () => {
    // set(merge) rather than update(): an update() on a missing doc used to
    // surface as an unexplained `internal` error to the admin.
    await adminDb().doc(`users/${WAITER_UID}`).delete()

    await call('updateUser', { uid: WAITER_UID, displayName: 'Pincér', role: 'waiter' })

    const doc = await adminDb().doc(`users/${WAITER_UID}`).get()
    expect(doc.get('role')).toBe('waiter')
  })

  it('refuses to let an admin change their own role', async () => {
    await seedUser(SECOND_ADMIN_UID, 'admin') // not the last-admin case

    await expect(
      call('updateUser', { uid: CALLER_UID, displayName: CALLER_UID, role: 'waiter' }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })

    const user = await adminAuth().getUser(CALLER_UID)
    expect(user.customClaims?.['role']).toBe('admin')
  })

  it('lets an admin rename themselves', async () => {
    await call('updateUser', { uid: CALLER_UID, displayName: 'Saját Név', role: 'admin' })

    const user = await adminAuth().getUser(CALLER_UID)
    expect(user.displayName).toBe('Saját Név')
    expect(user.customClaims?.['role']).toBe('admin')
  })

  it('refuses to demote the last active admin', async () => {
    await seedUser(SECOND_ADMIN_UID, 'admin', false) // exists but deactivated

    await expect(
      call('updateUser', { uid: CALLER_UID, displayName: CALLER_UID, role: 'waiter' }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  })

  it('allows demoting an admin while another active admin remains', async () => {
    await seedUser(SECOND_ADMIN_UID, 'admin')

    await call('updateUser', { uid: SECOND_ADMIN_UID, displayName: 'Lefokozva', role: 'waiter' })

    const user = await adminAuth().getUser(SECOND_ADMIN_UID)
    expect(user.customClaims?.['role']).toBe('waiter')
  })
})

describe('deleteUser', () => {
  it('removes both the auth account and the document', async () => {
    await call('deleteUser', { uid: WAITER_UID })

    await expect(adminAuth().getUser(WAITER_UID)).rejects.toThrow()
    const doc = await adminDb().doc(`users/${WAITER_UID}`).get()
    expect(doc.exists).toBe(false)
  })

  it('refuses to delete the calling admin', async () => {
    await expect(call('deleteUser', { uid: CALLER_UID })).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })
  })

  it('refuses to delete the last active admin', async () => {
    await seedUser(SECOND_ADMIN_UID, 'admin')
    // Sign in as the second admin so the target is not the caller.
    const token = await adminAuth().createCustomToken(SECOND_ADMIN_UID, { role: 'admin' })
    await signInWithCustomToken(auth, token)
    await adminDb().doc(`users/${SECOND_ADMIN_UID}`).update({ active: false })

    await expect(call('deleteUser', { uid: CALLER_UID })).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })
    await expect(adminAuth().getUser(CALLER_UID)).resolves.toBeTruthy()
  })

  it('waiter cannot delete anyone', async () => {
    const token = await adminAuth().createCustomToken(WAITER_UID, { role: 'waiter' })
    await signInWithCustomToken(auth, token)

    await expect(call('deleteUser', { uid: CALLER_UID })).rejects.toMatchObject({
      code: 'functions/permission-denied',
    })
  })
})

describe('deactivateUser / reactivateUser', () => {
  it('deactivating disables the account and flags the document', async () => {
    await call('deactivateUser', { uid: WAITER_UID })

    const user = await adminAuth().getUser(WAITER_UID)
    const doc = await adminDb().doc(`users/${WAITER_UID}`).get()
    expect(user.disabled).toBe(true)
    expect(doc.get('active')).toBe(false)
  })

  it('reactivating re-enables the account and the document', async () => {
    await call('deactivateUser', { uid: WAITER_UID })
    await call('reactivateUser', { uid: WAITER_UID })

    const user = await adminAuth().getUser(WAITER_UID)
    const doc = await adminDb().doc(`users/${WAITER_UID}`).get()
    expect(user.disabled).toBe(false)
    expect(doc.get('active')).toBe(true)
  })

  it('refuses to deactivate the last active admin', async () => {
    await seedUser(SECOND_ADMIN_UID, 'admin')
    const token = await adminAuth().createCustomToken(SECOND_ADMIN_UID, { role: 'admin' })
    await signInWithCustomToken(auth, token)
    await adminDb().doc(`users/${SECOND_ADMIN_UID}`).update({ active: false })

    await expect(call('deactivateUser', { uid: CALLER_UID })).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })

    const user = await adminAuth().getUser(CALLER_UID)
    expect(user.disabled).toBe(false)
  })
})
