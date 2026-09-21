/**
 * Integration tests for the freeTable atomic mutation.
 *
 * freeTable(id, openOrderId?) is a client-side API function that:
 *  - Without orderId: plain updateDoc (table → free, reservation → null)
 *  - With orderId:    refuses while a bill of that order is unpaid, otherwise
 *                     runTransaction closing the order + freeing the table atomically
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
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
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

async function assertNoUnpaidBills(orderId: string) {
  const bills = await getDocs(
    query(collection(db, 'bills'), where('orderId', '==', orderId)),
  )
  if (bills.docs.some((d) => d.get('paid') !== true)) {
    throw new Error('UNPAID_BILLS')
  }
}

async function freeTable(id: string, openOrderId?: string | null) {
  if (!openOrderId) {
    return updateDoc(doc(db, 'tables', id), { status: 'free', reservation: null })
  }
  await assertNoUnpaidBills(openOrderId)
  return runTransaction(db, async (tx) => {
    tx.update(doc(db, 'orders', openOrderId), { status: 'closed', updatedAt: serverTimestamp() })
    tx.update(doc(db, 'tables', id), { status: 'free', reservation: null })
  })
}

// ── setup / teardown ──────────────────────────────────────────────────────────

async function clearEmulatorData() {
  const batch = adminDb().batch()
  for (const col of ['tables', 'orders', 'bills']) {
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

  // The manual override must not discard revenue: settleBill is what frees a
  // table in the normal flow, once the last bill is settled.
  it('refuses to free the table while a bill of the order is unpaid', async () => {
    await seedOccupiedTable()
    await seedOpenOrder()
    await adminDb().collection('bills').doc('bill-1').set({
      tableId: TABLE_ID, orderId: ORDER_ID, itemIds: ['i1'],
      totalHuf: 800, tipHuf: 0, paid: false, paidAt: null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    })

    await expect(freeTable(TABLE_ID, ORDER_ID)).rejects.toThrow('UNPAID_BILLS')

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.status).toBe('occupied')
    const orderSnap = await getDoc(doc(db, 'orders', ORDER_ID))
    expect(orderSnap.data()?.status).toBe('open')
  })

  it('frees the table once every bill of the order is paid', async () => {
    await seedOccupiedTable()
    await seedOpenOrder()
    await adminDb().collection('bills').doc('bill-1').set({
      tableId: TABLE_ID, orderId: ORDER_ID, itemIds: ['i1'],
      totalHuf: 800, tipHuf: 0, paid: true, paidAt: null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    })

    await freeTable(TABLE_ID, ORDER_ID)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.status).toBe('free')
  })

  it('clears stale reservation metadata when freeing', async () => {
    await seedOccupiedTable(true)
    await seedOpenOrder()

    await freeTable(TABLE_ID, ORDER_ID)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.reservation).toBeNull()
  })
})
