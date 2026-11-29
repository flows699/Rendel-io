/**
 * Integration tests for opening an order and seating the table.
 *
 * Two rules under test:
 *  - opening a table must NOT mark it occupied — only the first added item
 *    does. A waiter who opens a free (green) table and walks away without
 *    ordering has to leave it green.
 *  - one table never gets two open orders, even when two waiters tap it at
 *    the same instant. This is why openOrder is a Cloud Function: the
 *    existence query has to run inside the creating transaction, and the
 *    client SDK cannot query inside one.
 *
 * openOrder is called for real here (httpsCallable), not replicated.
 * addOrderItem is still mirrored, because src/features/orders/api.ts imports
 * import.meta.env (Vite-only) through the shared db singleton.
 *
 * Requires Firebase emulators:
 *   firebase emulators:exec --only auth,firestore,functions "npm run test:integration"
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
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
const functions = getFunctions(clientApp, 'us-central1')

connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
connectFirestoreEmulator(db, '127.0.0.1', 8080)
connectFunctionsEmulator(functions, '127.0.0.1', 5001)

const WAITER_UID = 'test-waiter'

async function signInAsWaiter() {
  const token = await adminApp.auth().createCustomToken(WAITER_UID, { role: 'waiter' })
  await signInWithCustomToken(auth, token)
}

// ── the real callable + a mirror of addOrderItem ─────────────────────────────

const openOrderFn = httpsCallable<{ tableId: string }, { orderId: string }>(
  functions,
  'openOrder',
)

async function openOrderForTable(tableId: string): Promise<string> {
  const result = await openOrderFn({ tableId })
  return result.data.orderId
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
  // Recursive: items left under an already deleted order are invisible to a
  // collection query, and settleBill would count them as unbilled.
  await adminDb().recursiveDelete(adminDb().collection('orders'))
  await adminDb().recursiveDelete(adminDb().collection('tables'))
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

describe('openOrder + addOrderItem', () => {
  const TABLE_ID = 'table-1'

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

    await openOrderForTable(TABLE_ID)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.['status']).toBe('free')
  })

  it('seats the table on the first added item', async () => {
    await seedFreeTable()
    const orderId = await openOrderForTable(TABLE_ID)

    await addOrderItem(orderId, TABLE_ID, 2200, 1)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.['status']).toBe('occupied')
  })

  it('reuses the existing open order instead of creating a second one', async () => {
    await seedFreeTable()
    const first = await openOrderForTable(TABLE_ID)

    const second = await openOrderForTable(TABLE_ID)

    expect(second).toBe(first)
    const orders = await adminDb().collection('orders').where('tableId', '==', TABLE_ID).get()
    expect(orders.size).toBe(1)
  })

  // The regression test for the check-then-act race the callable replaced:
  // two simultaneous taps used to produce two open orders on one table, and
  // useActiveOrder's limit(1) would then pick between them arbitrarily.
  it('two simultaneous calls produce exactly one open order', async () => {
    await seedFreeTable()

    const ids = await Promise.all([
      openOrderForTable(TABLE_ID),
      openOrderForTable(TABLE_ID),
      openOrderForTable(TABLE_ID),
    ])

    expect(new Set(ids).size).toBe(1)
    const orders = await adminDb().collection('orders').where('tableId', '==', TABLE_ID).get()
    expect(orders.size).toBe(1)
  })

  it('stamps the caller from the token, not from the payload', async () => {
    await seedFreeTable()

    const orderId = await openOrderForTable(TABLE_ID)

    const order = await adminDb().doc(`orders/${orderId}`).get()
    expect(order.data()?.['waiterId']).toBe(WAITER_UID)
    expect(order.data()?.['status']).toBe('open')
  })

  it('rejects an unknown table', async () => {
    await expect(openOrderForTable('no-such-table')).rejects.toMatchObject({
      code: 'functions/not-found',
    })
  })

  it('keeps the table occupied when further items are added', async () => {
    await seedFreeTable()
    const orderId = await openOrderForTable(TABLE_ID)

    await addOrderItem(orderId, TABLE_ID, 2200, 1)
    await addOrderItem(orderId, TABLE_ID, 700, 2)

    const tableSnap = await getDoc(doc(db, 'tables', TABLE_ID))
    expect(tableSnap.data()?.['status']).toBe('occupied')
    const items = await adminDb().collection(`orders/${orderId}/items`).get()
    expect(items.size).toBe(2)
  })
})
