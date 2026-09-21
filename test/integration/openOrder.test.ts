/**
 * Integration tests for opening an order and seating the table.
 *
 * The rule under test: opening a table must NOT mark it occupied — only the
 * first added item does. A waiter who opens a free (green) table and walks away
 * without ordering has to leave it green.
 *
 * As in freeTable.test.ts, the api.ts logic is replicated here rather than
 * imported, because that module uses import.meta.env (Vite-only) and a
 * singleton db instance.
 *
 * Requires Firebase emulators:
 *   firebase emulators:exec --only auth,firestore "npm run test:integration"
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  query,
  runTransaction,
  serverTimestamp,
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
// Signed in as a waiter with the role claim, so the writes under test go
// through the real firestore.rules path a waiter takes in the app.
// apiKey is required by getAuth even against the emulator; any string works.
const clientApp = initializeApp(
  { projectId: PROJECT_ID, apiKey: 'fake-api-key' },
  'open-order-test',
)
const auth = getAuth(clientApp)
const db = getFirestore(clientApp)

connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
connectFirestoreEmulator(db, '127.0.0.1', 8080)

const WAITER_UID = 'test-waiter'

async function signInAsWaiter() {
  const token = await adminApp.auth().createCustomToken(WAITER_UID, { role: 'waiter' })
  await signInWithCustomToken(auth, token)
}

// ── helpers mirroring src/features/orders/api.ts ─────────────────────────────

async function openOrderForTable(tableId: string, waiterId: string): Promise<string> {
  const ordersCol = collection(db, 'orders')
  const existing = await getDocs(
    query(
      ordersCol,
      where('tableId', '==', tableId),
      where('status', '==', 'open'),
      limit(1),
    ),
  )
  const openId = existing.docs[0]?.id
  if (openId) return openId

  const snap = await addDoc(ordersCol, {
    tableId,
    waiterId,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return snap.id
}

function addOrderItem(orderId: string, tableId: string, priceHuf: number, quantity: number) {
  const itemRef = doc(collection(db, 'orders', orderId, 'items'))
  const tableRef = doc(db, 'tables', tableId)

  return runTransaction(db, async (tx) => {
    const tableSnap = await tx.get(tableRef)

    tx.set(itemRef, {
      productId: 'prod-1',
      productNameSnapshot: 'Mojito',
      priceHufSnapshot: priceHuf,
      quantity,
      status: 'new',
      createdAt: serverTimestamp(),
      completedAt: null,
    })

    if (tableSnap.data()?.['status'] !== 'occupied') {
      tx.update(tableRef, { status: 'occupied' })
    }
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
  await signInAsWaiter()
})

beforeEach(clearEmulatorData)

afterAll(async () => {
  await adminDb().terminate()
  await adminApp.delete()
})

// ── tests ─────────────────────────────────────────────────────────────────────

describe('openOrderForTable + addOrderItem', () => {
  const TABLE_ID = 'table-1'
  const WAITER_ID = WAITER_UID

  async function seedFreeTable() {
    await adminDb().doc(`tables/${TABLE_ID}`).set({
      number: 1,
      capacity: 4,
      shape: 'rect',
      status: 'free',
      x: 50,
      y: 50,
      width: 90,
      height: 90,
      reservation: null,
    })
  }

  it('leaves the table free when an order is opened but nothing is ordered', async () => {
    await seedFreeTable()

    await openOrderForTable(TABLE_ID, WAITER_ID)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.['status']).toBe('free')
  })

  it('seats the table on the first added item', async () => {
    await seedFreeTable()
    const orderId = await openOrderForTable(TABLE_ID, WAITER_ID)

    await addOrderItem(orderId, TABLE_ID, 2200, 1)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.['status']).toBe('occupied')
  })

  it('reuses the existing open order instead of creating a second one', async () => {
    await seedFreeTable()
    const first = await openOrderForTable(TABLE_ID, WAITER_ID)

    const second = await openOrderForTable(TABLE_ID, WAITER_ID)

    expect(second).toBe(first)
    const orders = await adminDb().collection('orders').where('tableId', '==', TABLE_ID).get()
    expect(orders.size).toBe(1)
  })

  it('keeps the table occupied when further items are added', async () => {
    await seedFreeTable()
    const orderId = await openOrderForTable(TABLE_ID, WAITER_ID)

    await addOrderItem(orderId, TABLE_ID, 2200, 1)
    await addOrderItem(orderId, TABLE_ID, 700, 2)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.['status']).toBe('occupied')
    const items = await adminDb().collection(`orders/${orderId}/items`).get()
    expect(items.size).toBe(2)
  })
})
