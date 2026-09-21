/**
 * Integration tests for createUser Cloud Function.
 * Requires Firebase emulators: firebase emulators:exec --only auth,firestore,functions "npm run test:integration"
 */
import { initializeApp, getApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as admin from 'firebase-admin'

const PROJECT_ID = 'demo-rendel-io'

let adminApp: admin.app.App

function initAdmin() {
  const existing = admin.apps.find((a) => a?.name === 'create-user-test')
  if (existing) {
    adminApp = existing
  } else {
    adminApp = admin.initializeApp({ projectId: PROJECT_ID, apiKey: 'fake-api-key' }, 'create-user-test')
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
    clientApp = getApp('create-user-client')
  } catch {
    clientApp = initializeApp({ projectId: PROJECT_ID, apiKey: 'fake-api-key' }, 'create-user-client')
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

async function signInAs(role: 'admin' | 'bartender' | 'waiter') {
  const token = await adminAuth().createCustomToken('test-caller-' + role, { role })
  const auth = getAuth(clientApp)
  await signInWithCustomToken(auth, token)
}

async function deleteUserByEmail(email: string) {
  try {
    const user = await adminAuth().getUserByEmail(email)
    await adminAuth().deleteUser(user.uid)
  } catch {
    // not found — ok
  }
}

beforeEach(async () => {
  await deleteUserByEmail('newwaiter@test.com')
  await deleteUserByEmail('dup@test.com')
})

describe('createUser', () => {
  const callFn = () => httpsCallable(getFunctions(clientApp, 'us-central1'), 'createUser')

  it('happy path — creates auth user, sets claim, writes Firestore doc', async () => {
    await signInAs('admin')
    const result = await callFn()({
      email: 'newwaiter@test.com',
      password: 'securepass123',
      displayName: 'Test Waiter',
      role: 'waiter',
    })

    const data = result.data as { uid: string }
    expect(typeof data.uid).toBe('string')

    // Auth user was created with correct claim
    const authUser = await adminAuth().getUser(data.uid)
    expect(authUser.customClaims?.['role']).toBe('waiter')

    // Firestore doc was written
    const userDoc = await adminFirestore().doc(`users/${data.uid}`).get()
    expect(userDoc.exists).toBe(true)
    expect(userDoc.data()?.role).toBe('waiter')
    expect(userDoc.data()?.email).toBe('newwaiter@test.com')
    expect(userDoc.data()?.active).toBe(true)
  })

  it('wrong role — non-admin gets permission-denied', async () => {
    await signInAs('waiter')
    await expect(
      callFn()({
        email: 'newwaiter@test.com',
        password: 'securepass123',
        displayName: 'Test Waiter',
        role: 'waiter',
      }),
    ).rejects.toMatchObject({ code: 'functions/permission-denied' })
  })

  it('bartender gets permission-denied', async () => {
    await signInAs('bartender')
    await expect(
      callFn()({
        email: 'newwaiter@test.com',
        password: 'securepass123',
        displayName: 'Test Waiter',
        role: 'waiter',
      }),
    ).rejects.toMatchObject({ code: 'functions/permission-denied' })
  })

  it('duplicate email — gets already-exists error', async () => {
    // Pre-create the user in Auth emulator
    await adminAuth().createUser({ email: 'dup@test.com', password: 'password123' })

    await signInAs('admin')
    await expect(
      callFn()({
        email: 'dup@test.com',
        password: 'securepass123',
        displayName: 'Duplicate',
        role: 'waiter',
      }),
    ).rejects.toMatchObject({ code: 'functions/already-exists' })
  })
})
