/**
 * Integration tests for the settleBill Cloud Function.
 *
 * This is the function that could not live on the client. Two invariants it
 * exists to hold, neither of which firestore.rules or a client transaction
 * can express:
 *
 *  - the table is freed only when every bill of the order is paid AND no
 *    non-cancelled item is left unbilled. The old client code collected the sibling
 *    bill ids *before* the transaction, so a bill created in between was
 *    simply absent from the check.
 *  - a bill's totalHuf is recomputed from the item documents it references,
 *    and a bill that disagrees is refused rather than settled.
 *
 * The function is called for real (httpsCallable); nothing is replicated.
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
const ORDER_ID = 'o1'
const TABLE_ID = 't1'

// ── admin SDK (bypasses rules, used for test setup and assertions) ────────────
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

// ── client SDK (calls the function as a real signed-in user) ──────────────────
const clientApp = initializeApp(
  { projectId: PROJECT_ID, apiKey: 'fake-api-key' },
  'settle-bill-test',
)
const auth = getAuth(clientApp)
const db = getFirestore(clientApp)
const functions = getFunctions(clientApp, 'us-central1')

connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
connectFirestoreEmulator(db, '127.0.0.1', 8080)
connectFunctionsEmulator(functions, '127.0.0.1', 5001)

async function signInAs(role: 'admin' | 'bartender' | 'waiter') {
  const token = await adminApp.auth().createCustomToken('test-' + role, { role })
  await signInWithCustomToken(auth, token)
}

interface SettleInput {
  billId: string
  tipHuf: number
  currency: 'HUF' | 'EUR'
  paidAmountMinor: number
  eurRateHuf: number | null
}

const settleBillFn = httpsCallable<SettleInput, { success: boolean }>(functions, 'settleBill')

/** Settles in HUF with no tip — the common case, spelled out once. */
function settleHuf(billId: string, totalHuf: number, tipHuf = 0) {
  return settleBillFn({
    billId,
    tipHuf,
    currency: 'HUF',
    paidAmountMinor: totalHuf + tipHuf,
    eurRateHuf: null,
  })
}

// ── fixtures ──────────────────────────────────────────────────────────────────

async function clearEmulatorData() {
  const batch = adminDb().batch()
  for (const col of ['orders', 'bills', 'tables', 'settings']) {
    const snap = await adminDb().collection(col).get()
    snap.docs.forEach((d) => batch.delete(d.ref))
    if (col === 'orders') {
      for (const orderDoc of snap.docs) {
        const items = await orderDoc.ref.collection('items').get()
        items.docs.forEach((item) => batch.delete(item.ref))
      }
    }
  }
  await batch.commit()
}

/** An occupied table with an open order and `count` served beers at 800 Ft. */
async function seedOccupiedTable(count: number) {
  await adminDb().doc(`tables/${TABLE_ID}`).set({
    number: 1, capacity: 4, shape: 'rect', status: 'occupied', reservation: null,
  })
  await adminDb().doc(`orders/${ORDER_ID}`).set({
    tableId: TABLE_ID, waiterId: 'test-waiter', status: 'open',
    createdAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: null,
  })
  for (let i = 0; i < count; i++) {
    await adminDb().doc(`orders/${ORDER_ID}/items/beer${i}`).set({
      productId: 'prod-beer', productNameSnapshot: 'Sör',
      priceHufSnapshot: 800, quantity: 1, status: 'served', createdAt: null,
    })
  }
}

/** Attaches the given items to a new bill, the way createBill would. */
async function seedBill(itemIds: string[], totalHufOverride?: number): Promise<string> {
  const billRef = adminDb().collection('bills').doc()
  let totalHuf = 0
  for (const id of itemIds) {
    const snap = await adminDb().doc(`orders/${ORDER_ID}/items/${id}`).get()
    totalHuf += (snap.get('priceHufSnapshot') as number) * (snap.get('quantity') as number)
  }
  await billRef.set({
    tableId: TABLE_ID,
    orderId: ORDER_ID,
    itemIds,
    totalHuf: totalHufOverride ?? totalHuf,
    tipHuf: 0,
    paid: false,
    paidAt: null,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  })
  for (const id of itemIds) {
    await adminDb().doc(`orders/${ORDER_ID}/items/${id}`).update({ billId: billRef.id })
  }
  return billRef.id
}

beforeAll(() => {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = '127.0.0.1:9099'
  initAdmin()
})

beforeEach(clearEmulatorData)

afterAll(async () => {
  await adminDb().terminate()
  await adminApp.delete()
})

// ── tests ─────────────────────────────────────────────────────────────────────

describe('settleBill', () => {
  it('happy path — marks the bill paid, closes the order and frees the table', async () => {
    await seedOccupiedTable(1)
    const billId = await seedBill(['beer0'])
    await signInAs('waiter')

    await settleHuf(billId, 800)

    const bill = await adminDb().doc(`bills/${billId}`).get()
    expect(bill.get('paid')).toBe(true)
    expect(bill.get('paidAt')).not.toBeNull()
    expect(bill.get('paymentCurrency')).toBe('HUF')
    expect(bill.get('paidAmountMinor')).toBe(800)

    const order = await adminDb().doc(`orders/${ORDER_ID}`).get()
    expect(order.get('status')).toBe('closed')
    const table = await adminDb().doc(`tables/${TABLE_ID}`).get()
    expect(table.get('status')).toBe('free')
  })

  it('records a tip without mixing it into the revenue total', async () => {
    await seedOccupiedTable(1)
    const billId = await seedBill(['beer0'])
    await signInAs('waiter')

    await settleHuf(billId, 800, 200)

    const bill = await adminDb().doc(`bills/${billId}`).get()
    expect(bill.get('totalHuf')).toBe(800)
    expect(bill.get('tipHuf')).toBe(200)
    expect(bill.get('paidAmountMinor')).toBe(1000)
  })

  it('bartender cannot settle a bill', async () => {
    await seedOccupiedTable(1)
    const billId = await seedBill(['beer0'])
    await signInAs('bartender')

    await expect(settleHuf(billId, 800)).rejects.toMatchObject({
      code: 'functions/permission-denied',
    })
  })

  it('refuses to settle the same bill twice', async () => {
    await seedOccupiedTable(1)
    const billId = await seedBill(['beer0'])
    await signInAs('waiter')

    await settleHuf(billId, 800)
    await expect(settleHuf(billId, 800)).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })
  })

  // firestore.rules cannot compare a bill's total against the documents it
  // references — that needs reads. So a waiter *can* write a forged total,
  // and the server simply refuses to settle it.
  it('refuses a bill whose stored total disagrees with its items', async () => {
    await seedOccupiedTable(1)
    const billId = await seedBill(['beer0'], 1) // 1 Ft for an 800 Ft beer
    await signInAs('waiter')

    await expect(settleHuf(billId, 1)).rejects.toMatchObject({
      code: 'functions/failed-precondition',
      message: 'BILL_TOTAL_MISMATCH',
    })

    const bill = await adminDb().doc(`bills/${billId}`).get()
    expect(bill.get('paid')).toBe(false)
    const table = await adminDb().doc(`tables/${TABLE_ID}`).get()
    expect(table.get('status')).toBe('occupied')
  })

  it('refuses a payment amount that does not match the bill', async () => {
    await seedOccupiedTable(1)
    const billId = await seedBill(['beer0'])
    await signInAs('waiter')

    await expect(
      settleBillFn({
        billId, tipHuf: 0, currency: 'HUF', paidAmountMinor: 10, eurRateHuf: null,
      }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  })

  // The bug this whole function was written for: the old client code read the
  // sibling bill ids *before* the transaction, so a bill created in between
  // was missing from the "is everything paid?" check and the table was freed
  // with an unpaid bill on it.
  it('does not free the table while a sibling bill is unpaid', async () => {
    await seedOccupiedTable(2)
    const billA = await seedBill(['beer0'])
    const billB = await seedBill(['beer1'])
    await signInAs('waiter')

    await settleHuf(billA, 800)

    const order = await adminDb().doc(`orders/${ORDER_ID}`).get()
    expect(order.get('status')).toBe('open')
    const table = await adminDb().doc(`tables/${TABLE_ID}`).get()
    expect(table.get('status')).toBe('occupied')

    await settleHuf(billB, 800)

    const orderAfter = await adminDb().doc(`orders/${ORDER_ID}`).get()
    expect(orderAfter.get('status')).toBe('closed')
    const tableAfter = await adminDb().doc(`tables/${TABLE_ID}`).get()
    expect(tableAfter.get('status')).toBe('free')
  })

  it('does not free the table while a served item is still unbilled', async () => {
    await seedOccupiedTable(2)
    const billId = await seedBill(['beer0']) // beer1 stays unbilled
    await signInAs('waiter')

    await settleHuf(billId, 800)

    const bill = await adminDb().doc(`bills/${billId}`).get()
    expect(bill.get('paid')).toBe(true)
    const table = await adminDb().doc(`tables/${TABLE_ID}`).get()
    expect(table.get('status')).toBe('occupied')
  })

  // A second round still at the bar is not served yet, but it is unbilled
  // revenue all the same: closing the order would drop it off the bar board.
  it('does not free the table while an item is still at the bar', async () => {
    await seedOccupiedTable(1)
    await adminDb().doc(`orders/${ORDER_ID}/items/beer1`).set({
      productId: 'prod-beer', productNameSnapshot: 'Sör',
      priceHufSnapshot: 800, quantity: 1, status: 'ready', createdAt: null,
    })
    const billId = await seedBill(['beer0'])
    await signInAs('waiter')

    await settleHuf(billId, 800)

    const bill = await adminDb().doc(`bills/${billId}`).get()
    expect(bill.get('paid')).toBe(true)
    const order = await adminDb().doc(`orders/${ORDER_ID}`).get()
    expect(order.get('status')).toBe('open')
    const table = await adminDb().doc(`tables/${TABLE_ID}`).get()
    expect(table.get('status')).toBe('occupied')
  })

  it('settles in euro at the venue rate', async () => {
    await seedOccupiedTable(1)
    await adminDb().doc('settings/general').set({ eurRateHuf: 400, updatedAt: null })
    const billId = await seedBill(['beer0'])
    await signInAs('waiter')

    // 800 Ft at 400 Ft/EUR = 2.00 EUR = 200 cent
    await settleBillFn({
      billId, tipHuf: 0, currency: 'EUR', paidAmountMinor: 200, eurRateHuf: 400,
    })

    const bill = await adminDb().doc(`bills/${billId}`).get()
    expect(bill.get('paymentCurrency')).toBe('EUR')
    expect(bill.get('paidAmountMinor')).toBe(200)
    expect(bill.get('eurRateHuf')).toBe(400)
    expect(bill.get('totalHuf')).toBe(800)
  })

  it('refuses a euro rate the venue has not set', async () => {
    await seedOccupiedTable(1)
    await adminDb().doc('settings/general').set({ eurRateHuf: 400, updatedAt: null })
    const billId = await seedBill(['beer0'])
    await signInAs('waiter')

    // A rate of 1 Ft/EUR would let the guest settle 800 Ft with 8 euro cent.
    await expect(
      settleBillFn({
        billId, tipHuf: 0, currency: 'EUR', paidAmountMinor: 80000, eurRateHuf: 1,
      }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  })

  // The browser writes the bill and the rules cannot tie its tableId to the
  // order, so a forged tableId must not decide which table is freed.
  it('frees the order\'s table, not the one a forged bill names', async () => {
    await seedOccupiedTable(1)
    await adminDb().doc('tables/t7').set({
      number: 7, capacity: 4, shape: 'rect', status: 'occupied', reservation: null,
    })
    const billId = await seedBill(['beer0'])
    await adminDb().doc(`bills/${billId}`).update({ tableId: 't7' })
    await signInAs('waiter')

    await settleHuf(billId, 800)

    const realTable = await adminDb().doc(`tables/${TABLE_ID}`).get()
    expect(realTable.get('status')).toBe('free')
    const otherTable = await adminDb().doc('tables/t7').get()
    expect(otherTable.get('status')).toBe('occupied')
  })

  it('refuses to settle a bill on a closed order', async () => {
    await seedOccupiedTable(1)
    const billId = await seedBill(['beer0'])
    await adminDb().doc(`orders/${ORDER_ID}`).update({ status: 'closed' })
    await signInAs('waiter')

    await expect(settleHuf(billId, 800)).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })
    const bill = await adminDb().doc(`bills/${billId}`).get()
    expect(bill.get('paid')).toBe(false)
  })
})
