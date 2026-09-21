/**
 * Integration tests for the saveTable create flow.
 *
 * Specifically guards against the regression where `doc(db, 'tables').id`
 * (odd-segment collection reference) was used instead of
 * `doc(collection(db, 'tables')).id` (even-segment document reference),
 * which threw "Invalid document reference. Document references must have an
 * even number of segments" and silently aborted the save.
 *
 * Requires Firebase emulators:
 *   firebase emulators:exec --only auth,firestore "npm run test:integration"
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  setDoc,
} from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as admin from 'firebase-admin'

const PROJECT_ID = 'demo-rendel-io'

// ── admin SDK (bypasses rules, used for teardown) ──────────────────────────────
let adminApp: admin.app.App

function initAdmin() {
  if (admin.apps.length === 0) {
    adminApp = admin.initializeApp({ projectId: PROJECT_ID })
  } else {
    adminApp = admin.app()
  }
}

function adminDb() {
  return adminApp.firestore()
}

// ── client SDK (same pattern as src/features/tables/api.ts) ───────────────────
// Signed in with the role claim the app itself uses, so these writes take the
// same firestore.rules path as production. apiKey is required by getAuth even
// against the emulator; any string works.
const clientApp = initializeApp(
  { projectId: PROJECT_ID, apiKey: 'fake-api-key' },
  'save-table-test',
)
const auth = getAuth(clientApp)
const db = getFirestore(clientApp)

connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
connectFirestoreEmulator(db, '127.0.0.1', 8080)

async function signIn() {
  const token = await adminApp.auth().createCustomToken('test-admin', { role: 'admin' })
  await signInWithCustomToken(auth, token)
}

// ── helpers ───────────────────────────────────────────────────────────────────
async function clearEmulatorData() {
  const snap = await adminDb().collection('tables').get()
  const batch = adminDb().batch()
  snap.docs.forEach((d) => batch.delete(d.ref))
  await batch.commit()
}

// Mirrors the id-generation line in TableDialog.onSubmit after the fix:
//   const id = table?.id ?? doc(collection(db, 'tables')).id
function newTableId(): string {
  return doc(collection(db, 'tables')).id
}

beforeAll(async () => {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = '127.0.0.1:9099'
  initAdmin()
  await signIn()
})

beforeEach(clearEmulatorData)

afterAll(async () => {
  await adminDb().terminate()
  await adminApp.delete()
})

// ── tests ─────────────────────────────────────────────────────────────────────

describe('saveTable (create)', () => {
  it('generates a valid even-segment document id and writes the table', async () => {
    // Simulate what TableDialog.onSubmit does after the fix
    const id = newTableId()
    expect(id).toBeTruthy()

    const tableData = {
      number: 5,
      capacity: 4,
      shape: 'rect',
      status: 'free',
      x: 455,
      y: 305,
      width: 90,
      height: 90,
      reservation: null,
    }

    // doc(db, 'tables', id) is valid — two segments
    const ref = doc(db, 'tables', id)
    await setDoc(ref, tableData)

    const snap = await getDoc(ref)
    expect(snap.exists()).toBe(true)
    expect(snap.data()?.number).toBe(5)
    expect(snap.data()?.status).toBe('free')
  })

  it('two consecutive creates produce distinct document ids', async () => {
    const id1 = newTableId()
    const id2 = newTableId()
    expect(id1).not.toBe(id2)
  })

  it('saved table is readable back with correct fields', async () => {
    const id = newTableId()
    const tableData = {
      number: 1,
      capacity: 2,
      shape: 'circle',
      status: 'free',
      x: 100,
      y: 100,
      width: 90,
      height: 90,
      reservation: null,
    }
    await setDoc(doc(db, 'tables', id), tableData)

    const snap = await getDoc(doc(db, 'tables', id))
    const data = snap.data()
    expect(data?.shape).toBe('circle')
    expect(data?.capacity).toBe(2)
    expect(data?.reservation).toBeNull()
  })
})
