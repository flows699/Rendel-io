/**
 * Integration tests for per-unit bill splitting (createBill/releaseBill).
 *
 * Exercises the actual multi-document transactions against the emulator,
 * signed in as a real waiter — the pure-logic tests in
 * src/features/billing/billing.test.ts cover planAllocation/grouping math in
 * isolation, and the rules tests cover allow/deny per role, but neither can
 * verify that the transaction as a whole is atomic and conserves quantity.
 *
 * We replicate the transaction bodies from src/features/billing/api.ts rather
 * than importing it, because that module imports src/lib/firebase/init.ts,
 * which reads import.meta.env (Vite-only, unavailable in this Node test
 * environment) — same convention as test/integration/freeTable.test.ts and
 * test/integration/completeOrderItem.test.ts.
 *
 * Requires Firebase emulators:
 *   firebase emulators:exec --only auth,firestore "npm run test:integration"
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import {
  collection,
  connectFirestoreEmulator,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  runTransaction,
  serverTimestamp,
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
// apiKey is a placeholder — required by the installed firebase/auth SDK to
// initialize even against the emulator, never sent anywhere meaningful here.
const clientApp = initializeApp({ projectId: PROJECT_ID, apiKey: 'fake-api-key' }, 'billing-test')
const auth = getAuth(clientApp)
const db = getFirestore(clientApp)

connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
connectFirestoreEmulator(db, '127.0.0.1', 8080)

async function signInAs(role: 'admin' | 'bartender' | 'waiter') {
  const token = await adminApp.auth().createCustomToken('test-' + role, { role })
  await signInWithCustomToken(auth, token)
}

// ── helpers mirroring src/features/billing/api.ts ─────────────────────────────
// Simplified for the single-group case exercised here: one whole item + one
// partial split, matching what BillingDialog actually builds per createBill call.

const ORDER_ID = 'o1'

interface WholePlan {
  itemId: string
}
interface PartialPlan {
  itemId: string
  take: number
  remain: number
}

async function createBillTx(
  tableId: string,
  wholes: WholePlan[],
  partial: PartialPlan | null,
): Promise<string> {
  const itemsCol = collection(db, 'orders', ORDER_ID, 'items')
  const billRef = doc(collection(db, 'bills'))
  const newRef = partial ? doc(itemsCol) : null

  await runTransaction(db, async (tx) => {
    const touchedIds = [...wholes.map((w) => w.itemId), ...(partial ? [partial.itemId] : [])]
    const snaps = new Map(
      await Promise.all(
        touchedIds.map(async (id) => [id, await tx.get(doc(itemsCol, id))] as const),
      ),
    )

    let totalHuf = 0
    const itemIds: string[] = []
    for (const w of wholes) {
      const data = snaps.get(w.itemId)!.data()!
      itemIds.push(w.itemId)
      totalHuf += data['priceHufSnapshot'] * data['quantity']
    }
    if (partial) {
      const data = snaps.get(partial.itemId)!.data()!
      itemIds.push(newRef!.id)
      totalHuf += data['priceHufSnapshot'] * partial.take
    }

    // No `id` field: the real createBill writes through billConverter, whose
    // toFirestore strips it — and firestore.rules now pins the bill's keys
    // exactly, so an extra one is rejected.
    tx.set(billRef, {
      tableId,
      orderId: ORDER_ID,
      itemIds,
      totalHuf,
      tipHuf: 0,
      paid: false,
      paidAt: null,
      createdAt: serverTimestamp(),
    })

    for (const w of wholes) {
      tx.update(doc(itemsCol, w.itemId), { billId: billRef.id })
    }
    if (partial) {
      const original = snaps.get(partial.itemId)!.data()!
      tx.update(doc(itemsCol, partial.itemId), { quantity: partial.remain })
      tx.set(newRef!, {
        productId: original['productId'],
        productNameSnapshot: original['productNameSnapshot'],
        priceHufSnapshot: original['priceHufSnapshot'],
        quantity: partial.take,
        status: 'served',
        createdAt: original['createdAt'],
        completedAt: original['completedAt'] ?? null,
        billId: billRef.id,
      })
    }
  })

  return billRef.id
}

async function releaseBillTx(billId: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const billRef = doc(db, 'bills', billId)
    const billSnap = await tx.get(billRef)
    const bill = billSnap.data()
    if (!bill) throw new Error('Bill not found')
    if (bill['paid']) throw new Error('Cannot release a paid bill')

    for (const itemId of bill['itemIds'] as string[]) {
      tx.update(doc(db, 'orders', ORDER_ID, 'items', itemId), { billId: deleteField() })
    }
    tx.delete(billRef)
  })
}

// ── setup / teardown ──────────────────────────────────────────────────────────

async function clearEmulatorData() {
  const batch = adminDb().batch()
  for (const col of ['orders', 'bills']) {
    const snap = await adminDb().collection(col).get()
    snap.docs.forEach((d) => batch.delete(d.ref))
    for (const orderDoc of snap.docs) {
      if (col === 'orders') {
        const items = await orderDoc.ref.collection('items').get()
        items.docs.forEach((item) => batch.delete(item.ref))
      }
    }
  }
  await batch.commit()
}

async function seedOrderWithServedBeer(quantity: number) {
  await adminDb().doc(`orders/${ORDER_ID}`).set({
    tableId: 't1',
    waiterId: 'w1',
    status: 'open',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: null,
  })
  await adminDb().doc(`orders/${ORDER_ID}/items/beer1`).set({
    productId: 'prod-beer',
    productNameSnapshot: 'Sör',
    priceHufSnapshot: 800,
    quantity,
    status: 'served',
    createdAt: null,
  })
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

describe('per-unit bill splitting', () => {
  it('splits a served line: original keeps the unbilled remainder, a new doc carries the billed part', async () => {
    await seedOrderWithServedBeer(3)
    await signInAs('waiter')

    const billId = await createBillTx('t1', [], { itemId: 'beer1', take: 2, remain: 1 })

    const originalSnap = await getDoc(doc(db, `orders/${ORDER_ID}/items/beer1`))
    expect(originalSnap.data()?.['quantity']).toBe(1)
    expect(originalSnap.data()?.['billId']).toBeUndefined()

    const billSnap = await getDoc(doc(db, 'bills', billId))
    const itemIds = billSnap.data()?.['itemIds'] as string[]
    expect(itemIds).toHaveLength(1)
    expect(itemIds[0]).not.toBe('beer1')

    const newItemSnap = await getDoc(doc(db, `orders/${ORDER_ID}/items/${itemIds[0]}`))
    expect(newItemSnap.data()?.['quantity']).toBe(2)
    expect(newItemSnap.data()?.['billId']).toBe(billId)
    expect(newItemSnap.data()?.['priceHufSnapshot']).toBe(800)

    expect(billSnap.data()?.['totalHuf']).toBe(1600)

    // Quantity is conserved across the split: 1 (remainder) + 2 (billed) === 3 (original)
    expect((originalSnap.data()?.['quantity'] as number) + (newItemSnap.data()?.['quantity'] as number)).toBe(3)
  })

  it('splits the same line across two bills and the totals sum back to the unsplit total', async () => {
    await seedOrderWithServedBeer(3)
    await signInAs('waiter')

    // planAllocation never leaves a doc at quantity 0 (a doc that's fully
    // consumed is taken WHOLE, never left as a zero-remainder "partial") — so
    // the first split takes 1 of 3 (remain 2), and the second bill takes the
    // remaining 2 as a whole doc, exactly as BillingDialog would produce.
    const billAId = await createBillTx('t1', [], { itemId: 'beer1', take: 1, remain: 2 })
    const itemsAfterFirstSplit = await getDocs(collection(db, `orders/${ORDER_ID}/items`))
    const remainderDoc = itemsAfterFirstSplit.docs.find((d) => d.id === 'beer1')!
    expect(remainderDoc.data()['quantity']).toBe(2)

    const billBId = await createBillTx('t1', [{ itemId: 'beer1' }], null)

    const [billA, billB] = await Promise.all([
      getDoc(doc(db, 'bills', billAId)),
      getDoc(doc(db, 'bills', billBId)),
    ])
    expect((billA.data()?.['totalHuf'] as number) + (billB.data()?.['totalHuf'] as number)).toBe(2400)

    const originalSnap = await getDoc(doc(db, `orders/${ORDER_ID}/items/beer1`))
    expect(originalSnap.data()?.['billId']).toBe(billBId)
  })

  it('releaseBill clears billId and deletes the bill; item returns to the unbilled pool', async () => {
    await seedOrderWithServedBeer(2)
    await signInAs('waiter')

    const billId = await createBillTx('t1', [{ itemId: 'beer1' }], null)
    let itemSnap = await getDoc(doc(db, `orders/${ORDER_ID}/items/beer1`))
    expect(itemSnap.data()?.['billId']).toBe(billId)

    await releaseBillTx(billId)

    itemSnap = await getDoc(doc(db, `orders/${ORDER_ID}/items/beer1`))
    expect(itemSnap.data()?.['billId']).toBeUndefined() // absent, not null — schema is .optional() not .nullable()
    expect(itemSnap.data()?.['quantity']).toBe(2)

    const billSnap = await getDoc(doc(db, 'bills', billId))
    expect(billSnap.exists()).toBe(false)
  })

  it('refuses to release a paid bill', async () => {
    await seedOrderWithServedBeer(2)
    await signInAs('waiter')

    const billId = await createBillTx('t1', [{ itemId: 'beer1' }], null)
    await adminDb().doc(`bills/${billId}`).update({ paid: true })

    await expect(releaseBillTx(billId)).rejects.toThrow()

    // Nothing was torn loose — item is still attached, bill still exists.
    const itemSnap = await getDoc(doc(db, `orders/${ORDER_ID}/items/beer1`))
    expect(itemSnap.data()?.['billId']).toBe(billId)
  })

  it('a stale allocation (item already billed elsewhere) aborts the whole transaction', async () => {
    await seedOrderWithServedBeer(3)
    await signInAs('waiter')

    // Someone else already billed 2 of the 3 units.
    await createBillTx('t1', [], { itemId: 'beer1', take: 2, remain: 1 })
    const itemsSnap = await getDocs(collection(db, `orders/${ORDER_ID}/items`))
    expect(itemsSnap.docs).toHaveLength(2) // original (remain 1) + the first split doc

    // A second, uncoordinated split still targets the (now stale) original quantity of 3.
    await expect(createBillTx('t1', [], { itemId: 'beer1', take: 1, remain: 2 })).rejects.toThrow()
  })
})
