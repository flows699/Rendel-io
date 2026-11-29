/**
 * Integration tests for reverseOrderItem — undoing a completed item's sale, as a
 * remake ('new') or never billed ('cancelled'), with the ingredients either back
 * on the shelf ('restock') or lost ('waste').
 * Requires Firebase emulators: firebase emulators:exec --only auth,firestore,functions "npm run test:integration"
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as admin from 'firebase-admin'

const PROJECT_ID = 'demo-rendel-io'

let adminApp: admin.app.App

function initAdmin() {
  adminApp = admin.apps.length === 0 ? admin.initializeApp({ projectId: PROJECT_ID }) : admin.app()
}

function adminFirestore() {
  return adminApp.firestore()
}

const clientApp = initializeApp({ projectId: PROJECT_ID, apiKey: 'fake-api-key' }, 'reverse-test')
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

async function clearEmulatorData() {
  const batch = adminFirestore().batch()
  for (const col of ['orders', 'ingredients', 'recipes', 'products', 'stockMovements']) {
    const snap = await adminFirestore().collection(col).get()
    for (const d of snap.docs) {
      if (col === 'orders') {
        const items = await d.ref.collection('items').get()
        items.docs.forEach((item) => batch.delete(item.ref))
      }
      batch.delete(d.ref)
    }
  }
  await batch.commit()
}

beforeAll(() => {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = '127.0.0.1:9099'
  initAdmin()
})

beforeEach(clearEmulatorData)

afterAll(async () => {
  await adminApp.delete()
})

describe('reverseOrderItem', () => {
  const reverseFn = httpsCallable(functions, 'reverseOrderItem')
  const completeFn = httpsCallable(functions, 'completeOrderItem')

  /** A mojito with 40ml of rum, 200ml in stock, one item of quantity 1. */
  async function seedMojito() {
    await adminFirestore().doc('ingredients/rum').set({
      name: 'White Rum', baseUnit: 'ml', currentAmount: 200, lowStockThreshold: 50, active: true,
    })
    await adminFirestore().doc('products/mojito').set({
      name: 'Mojito', priceHuf: 1500, category: 'cocktail', active: true,
    })
    await adminFirestore().doc('recipes/mojito').set({
      id: 'mojito', productId: 'mojito',
      ingredients: [{ ingredientId: 'rum', amount: 40 }],
    })
    await adminFirestore().doc('orders/o1').set({
      tableId: 't1', waiterId: 'w1', status: 'open', createdAt: null, updatedAt: null,
    })
    await adminFirestore().doc('orders/o1/items/item1').set({
      productId: 'mojito', productNameSnapshot: 'Mojito',
      priceHufSnapshot: 1500, quantity: 1, status: 'new', createdAt: null,
    })
  }

  async function movements() {
    const snap = await adminFirestore().collection('stockMovements').get()
    return snap.docs.map((d) => d.data())
  }

  async function stock() {
    const snap = await adminFirestore().doc('ingredients/rum').get()
    return snap.data()?.['currentAmount'] as number | undefined
  }

  async function itemStatus() {
    const snap = await adminFirestore().doc('orders/o1/items/item1').get()
    return snap.data()?.['status'] as string | undefined
  }

  it("'cancelled' restores the balance the sale started from", async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    expect(await stock()).toBe(160)

    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' })

    expect(await stock()).toBe(200)
    expect(await itemStatus()).toBe('cancelled')

    const rows = await movements()
    expect(rows).toHaveLength(2)
    const reversal = rows.find((r) => r['reason'] === 'reversal')
    expect(reversal).toMatchObject({
      ingredientId: 'rum',
      delta: 40,
      balanceAfter: 200,
      orderId: 'o1',
      orderItemId: 'item1',
      userId: 'test-bartender',
    })
  })

  it("'new' plus a remake nets one drink: sale / reversal / sale", async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'new', stock: 'restock' })
    expect(await itemStatus()).toBe('new')
    expect(await stock()).toBe(200)

    await completeFn({ orderId: 'o1', itemId: 'item1' })

    expect(await stock()).toBe(160)
    expect(await itemStatus()).toBe('ready')
    const reasons = (await movements()).map((r) => r['reason']).sort()
    expect(reasons).toEqual(['reversal', 'sale', 'sale'])
  })

  it('a remake that breaks again is reversed again: sale / reversal / sale / reversal', async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'new', stock: 'restock' })
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    expect(await stock()).toBe(160)

    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' })

    expect(await stock()).toBe(200)
    expect(await itemStatus()).toBe('cancelled')
    const rows = await movements()
    expect(rows.map((r) => r['reason']).sort()).toEqual(['reversal', 'reversal', 'sale', 'sale'])
    expect(rows.filter((r) => r['reason'] === 'reversal').map((r) => r['delta'])).toEqual([40, 40])
  })

  // Idempotence comes out of the same query that finds the sale rows: no flag
  // field on the item is needed.
  it('a second reversal is refused and writes no second row', async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' })

    await expect(
      reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })

    expect(await movements()).toHaveLength(2)
    expect(await stock()).toBe(200)
  })

  it('a served item cannot be reversed — it is already at the guest', async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    await adminFirestore().doc('orders/o1/items/item1').update({ status: 'served' })

    await expect(
      reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })
    expect(await stock()).toBe(160)
  })

  it('a billed item cannot be reversed — the bill total would drift', async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    await adminFirestore().doc('orders/o1/items/item1').update({ billId: 'b1' })

    await expect(
      reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })
    expect(await movements()).toHaveLength(1)
  })

  it('a waiter is denied', async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    await signInAs('waiter')

    await expect(
      reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' }),
    ).rejects.toMatchObject({ code: 'functions/permission-denied' })
  })

  it('a ready item with no recipe flips status and writes no row', async () => {
    await adminFirestore().doc('orders/o1').set({
      tableId: 't1', waiterId: 'w1', status: 'open', createdAt: null, updatedAt: null,
    })
    await adminFirestore().doc('orders/o1/items/item1').set({
      productId: 'bottled-beer', productNameSnapshot: 'Palackos sör',
      priceHufSnapshot: 800, quantity: 1, status: 'new', createdAt: null,
    })
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })

    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' })

    expect(await itemStatus()).toBe('cancelled')
    expect(await movements()).toHaveLength(0)
  })

  // The reason the reversal reads the ledger instead of recomputing the recipe.
  it('a recipe edited between the sale and the reversal gives back the original amount', async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    expect(await stock()).toBe(160)

    // The bar decides a mojito takes 50ml from now on. Recomputing would hand
    // back 50 and leave the ledger permanently 10ml out.
    await adminFirestore().doc('recipes/mojito').set({
      id: 'mojito', productId: 'mojito',
      ingredients: [{ ingredientId: 'rum', amount: 50 }],
    })

    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' })

    expect(await stock()).toBe(200)
    expect((await movements()).find((r) => r['reason'] === 'reversal')?.['delta']).toBe(40)
  })

  it('an order that is no longer open cannot be reversed', async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    await adminFirestore().doc('orders/o1').update({ status: 'closed' })

    await expect(
      reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })
  })

  it("'waste' leaves the level alone and pairs the reversal with a waste row", async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })

    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'waste' })

    expect(await stock()).toBe(160)
    expect(await itemStatus()).toBe('cancelled')
    const rows = await movements()
    expect(rows.find((r) => r['reason'] === 'reversal')).toMatchObject({ delta: 40, balanceAfter: 200 })
    expect(rows.find((r) => r['reason'] === 'waste')).toMatchObject({
      ingredientId: 'rum',
      delta: -40,
      balanceAfter: 160,
      orderId: 'o1',
      orderItemId: 'item1',
    })
    // The ledger invariant: rows start from an empty ingredient here, so the
    // seeded 200 is the implicit opening balance.
    expect(200 + rows.reduce((sum, r) => sum + (r['delta'] as number), 0)).toBe(await stock())
  })

  // Waste rows are skipped when computing what is still owed; counting them
  // would hand back the spilled portion on the next reversal.
  it('a spilled drink remade and then cancelled gives back only the remake', async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'new', stock: 'waste' })
    await completeFn({ orderId: 'o1', itemId: 'item1' })
    expect(await stock()).toBe(120)

    await reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled', stock: 'restock' })

    expect(await stock()).toBe(160)
    expect((await movements()).map((r) => r['reason']).sort()).toEqual([
      'reversal', 'reversal', 'sale', 'sale', 'waste',
    ])
  })

  it('a call without the stock choice is rejected', async () => {
    await seedMojito()
    await signInAs('bartender')
    await completeFn({ orderId: 'o1', itemId: 'item1' })

    await expect(
      reverseFn({ orderId: 'o1', itemId: 'item1', target: 'cancelled' }),
    ).rejects.toMatchObject({ code: 'functions/invalid-argument' })
    expect(await stock()).toBe(160)
  })
})
