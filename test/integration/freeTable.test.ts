/**
 * Integration tests for the freeTable atomic mutation.
 *
 * freeTable(id, openOrderId?) is a client-side API function that:
 *  - Without orderId: plain updateDoc (table → free, reservation → null)
 *  - With orderId:    runTransaction closing the order + freeing the table atomically
 *
 * Tests exercise the transaction logic directly via the emulator client SDK
 * (the same approach used in completeOrderItem.test.ts) because api.ts uses
 * import.meta.env which is not available in the Node test environment.
 *
 * Requires Firebase emulators:
 *   firebase emulators:exec --only auth,firestore "npm run test:integration"
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as admin from 'firebase-admin'

const PROJECT_ID = 'demo-rendel-io'

// ── admin SDK (bypasses rules, used for test setup) ───────────────────────────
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

// ── client SDK (respects rules, used for the mutations under test) ────────────
// Signed in with the role claim the app itself uses, so these writes take the
// same firestore.rules path as production. apiKey is required by getAuth even
// against the emulator; any string works.
const clientApp = initializeApp(
  { projectId: PROJECT_ID, apiKey: 'fake-api-key' },
  'free-table-test',
)
const auth = getAuth(clientApp)
const db = getFirestore(clientApp)

connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
connectFirestoreEmulator(db, '127.0.0.1', 8080)

// Waiter: this is who presses "Asztal felszabadítása" in the app, and the
// rules let a waiter flip status and clear (only clear) the reservation.
async function signIn() {
  const token = await adminApp.auth().createCustomToken('test-waiter', { role: 'waiter' })
  await signInWithCustomToken(auth, token)
}

// ── helpers mirroring src/features/tables/api.ts ─────────────────────────────
// We replicate the function logic rather than importing api.ts because that
// module uses import.meta.env (Vite-only) and a singleton db instance.

function freeTable(id: string, openOrderId?: string | null) {
  if (!openOrderId) {
    return updateDoc(doc(db, 'tables', id), { status: 'free', reservation: null })
  }
  return runTransaction(db, async (tx) => {
    tx.update(doc(db, 'orders', openOrderId), { status: 'closed', updatedAt: serverTimestamp() })
    tx.update(doc(db, 'tables', id), { status: 'free', reservation: null })
  })
}

// ── setup / teardown ──────────────────────────────────────────────────────────

async function clearEmulatorData() {
  const batch = adminDb().batch()
  for (const col of ['tables', 'orders']) {
    const snap = await adminDb().collection(col).get()
    snap.docs.forEach((d) => batch.delete(d.ref))
  }
  await batch.commit()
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

describe('freeTable', () => {
  const TABLE_ID = 'table-1'
  const ORDER_ID = 'order-1'

  async function seedOccupiedTable(withReservation = false) {
    await adminDb().doc(`tables/${TABLE_ID}`).set({
      number: 1,
      capacity: 4,
      shape: 'rect',
      status: 'occupied',
      x: 50,
      y: 50,
      width: 90,
      height: 90,
      reservation: withReservation ? { name: 'Teszt Elek', note: '', at: null } : null,
    })
  }

  async function seedOpenOrder() {
    await adminDb().doc(`orders/${ORDER_ID}`).set({
      tableId: TABLE_ID,
      status: 'open',
      waiterId: 'waiter-1',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    })
  }

  it('frees an occupied table without touching any order when no orderId given', async () => {
    await seedOccupiedTable()

    await freeTable(TABLE_ID)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.status).toBe('free')
    expect(tableSnap.data()?.reservation).toBeNull()
  })

  it('atomically frees the table AND closes the open order', async () => {
    await seedOccupiedTable()
    await seedOpenOrder()

    await freeTable(TABLE_ID, ORDER_ID)

    const [tableSnap, orderSnap] = await Promise.all([
      getDoc(doc(db, 'tables', TABLE_ID)),
      getDoc(doc(db, 'orders', ORDER_ID)),
    ])

    expect(tableSnap.data()?.status).toBe('free')
    expect(tableSnap.data()?.reservation).toBeNull()
    expect(orderSnap.data()?.status).toBe('closed')
  })

  it('clears stale reservation metadata when freeing', async () => {
    await seedOccupiedTable(true)
    await seedOpenOrder()

    await freeTable(TABLE_ID, ORDER_ID)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.reservation).toBeNull()
  })
})
