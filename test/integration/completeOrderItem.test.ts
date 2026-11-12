/**
 * Integration tests for completeOrderItem Cloud Function.
 * Requires Firebase emulators: firebase emulators:exec --only auth,firestore,functions "npm run test:integration"
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken } from 'firebase/auth'
import { connectFirestoreEmulator, doc, getDoc, getFirestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as admin from 'firebase-admin'

const PROJECT_ID = 'demo-rendel-io'

// ── admin SDK (bypasses rules, used for test setup) ───────────────────────────
let adminApp: admin.app.App

function initAdmin() {
  if (admin.apps.length === 0) {
    adminApp = admin.initializeApp({
      projectId: PROJECT_ID,
    })
  } else {
    adminApp = admin.app()
  }
}

function adminFirestore() {
  return adminApp.firestore()
}

// ── client SDK (respects rules, used to call functions) ───────────────────────
const clientApp = initializeApp({ projectId: PROJECT_ID, apiKey: 'fake-api-key' }, 'integration-test')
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
  const cols = ['orders', 'ingredients', 'recipes', 'products', 'stockMovements']
  for (const col of cols) {
    const snap = await adminFirestore().collection(col).get()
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

beforeAll(() => {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = '127.0.0.1:9099'
  initAdmin()
})

beforeEach(clearEmulatorData)

afterAll(async () => {
  await adminApp.delete()
})

describe('completeOrderItem', () => {
  const callFn = httpsCallable(functions, 'completeOrderItem')

  async function seedHappyPath() {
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
      tableId: 't1', waiterId: 'w1', status: 'open',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: null,
    })
    await adminFirestore().doc('orders/o1/items/item1').set({
      productId: 'mojito', productNameSnapshot: 'Mojito',
      priceHufSnapshot: 1500, quantity: 2, status: 'new', createdAt: null,
    })
  }

  it('happy path — deducts stock and marks item ready', async () => {
    await seedHappyPath()
    await signInAs('bartender')

    const result = await callFn({ orderId: 'o1', itemId: 'item1' })
    expect((result.data as { success: boolean }).success).toBe(true)

    const itemSnap = await getDoc(doc(db, 'orders/o1/items/item1'))
    expect(itemSnap.data()?.status).toBe('ready')

    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    // 40ml × 2 = 80ml deducted from 200ml
    expect(rumSnap.data()?.currentAmount).toBe(120)
  })

  it('wrong role — waiter gets permission-denied', async () => {
    await seedHappyPath()
    await signInAs('waiter')

    await expect(callFn({ orderId: 'o1', itemId: 'item1' })).rejects.toMatchObject({
      code: 'functions/permission-denied',
    })
  })

  it('admin can complete an item (deducts stock, marks ready)', async () => {
    await seedHappyPath()
    await signInAs('admin')

    const result = await callFn({ orderId: 'o1', itemId: 'item1' })
    expect((result.data as { success: boolean }).success).toBe(true)

    const itemSnap = await getDoc(doc(db, 'orders/o1/items/item1'))
    expect(itemSnap.data()?.status).toBe('ready')

    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    // 40ml × 2 = 80ml deducted from 200ml
    expect(rumSnap.data()?.currentAmount).toBe(120)
  })

  it('insufficient stock — throws INSUFFICIENT_STOCK with ingredient name', async () => {
    await adminFirestore().doc('ingredients/rum').set({
      name: 'White Rum', baseUnit: 'ml', currentAmount: 30, lowStockThreshold: 50, active: true,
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
    await signInAs('bartender')

    try {
      await callFn({ orderId: 'o1', itemId: 'item1' })
      expect.fail('should have thrown')
    } catch (err: unknown) {
      const e = err as { code: string; details?: { ingredientNames?: string[] } }
      expect(e.code).toBe('functions/failed-precondition')
      expect(e.details?.ingredientNames).toContain('White Rum')
    }
  })

  it('forged negative quantity — refuses instead of minting stock', async () => {
    await seedHappyPath()
    // Written with the admin SDK, so it bypasses firestore.rules the way a
    // rules regression (or a doc predating the rule) would. The function is
    // the second line of defence: without its own check, 40ml × -100 would
    // increment the rum by 4000ml.
    await adminFirestore().doc('orders/o1/items/item1').update({ quantity: -100 })
    await signInAs('bartender')

    await expect(callFn({ orderId: 'o1', itemId: 'item1' })).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })

    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBe(200)
    const itemSnap = await adminFirestore().doc('orders/o1/items/item1').get()
    expect(itemSnap.data()?.status).toBe('new')
  })

  it('forged fractional quantity — refuses', async () => {
    await seedHappyPath()
    await adminFirestore().doc('orders/o1/items/item1').update({ quantity: 1.5 })
    await signInAs('bartender')

    await expect(callFn({ orderId: 'o1', itemId: 'item1' })).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })

    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBe(200)
  })

  // The recipe references an ingredient that does not exist. This used to be
  // skipped silently (`if (!snap.exists) return`) — the drink was served and
  // the stock model quietly drifted, with nothing anywhere to notice it.
  it('recipe pointing at a missing ingredient — refuses instead of skipping it', async () => {
    await seedHappyPath()
    await adminFirestore().doc('recipes/mojito').set({
      id: 'mojito', productId: 'mojito',
      ingredients: [
        { ingredientId: 'rum', amount: 40 },
        { ingredientId: 'nonexistent-mint', amount: 10 },
      ],
    })
    await signInAs('bartender')

    await expect(callFn({ orderId: 'o1', itemId: 'item1' })).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })

    // Nothing partially deducted: the whole transaction rolled back.
    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBe(200)
    const itemSnap = await adminFirestore().doc('orders/o1/items/item1').get()
    expect(itemSnap.data()?.status).toBe('new')
  })

  // Two rows for one ingredient used to compute both balances from the same
  // snapshot: the doc write kept only one deduction, the ledger got two rows,
  // and sum(delta) == currentAmount broke without any error.
  it('recipe listing an ingredient twice — refuses instead of drifting the ledger', async () => {
    await seedHappyPath()
    await adminFirestore().doc('recipes/mojito').set({
      id: 'mojito', productId: 'mojito',
      ingredients: [
        { ingredientId: 'rum', amount: 40 },
        { ingredientId: 'rum', amount: 20 },
      ],
    })
    await signInAs('bartender')

    await expect(callFn({ orderId: 'o1', itemId: 'item1' })).rejects.toMatchObject({
      code: 'functions/internal',
    })

    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBe(200)
    const movements = await adminFirestore().collection('stockMovements').get()
    expect(movements.size).toBe(0)
    const itemSnap = await adminFirestore().doc('orders/o1/items/item1').get()
    expect(itemSnap.data()?.status).toBe('new')
  })

  // A malformed ingredient doc used to evaluate `undefined < needed` as false,
  // pass the sufficiency check and land as increment(NaN).
  it('ingredient without currentAmount — refuses instead of writing NaN', async () => {
    await seedHappyPath()
    await adminFirestore().doc('ingredients/rum').set({
      name: 'White Rum', baseUnit: 'ml', lowStockThreshold: 50, active: true,
    })
    await signInAs('bartender')

    await expect(callFn({ orderId: 'o1', itemId: 'item1' })).rejects.toMatchObject({
      code: 'functions/internal',
    })

    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBeUndefined()
    const itemSnap = await adminFirestore().doc('orders/o1/items/item1').get()
    expect(itemSnap.data()?.status).toBe('new')
  })

  // A product with no recipe is not stock-tracked (bottled beer, soft drinks):
  // completing it is legitimate and deducts nothing. See DECISIONS.md.
  it('product without a recipe — completes without deducting anything', async () => {
    await adminFirestore().doc('ingredients/rum').set({
      name: 'White Rum', baseUnit: 'ml', currentAmount: 200, lowStockThreshold: 50, active: true,
    })
    await adminFirestore().doc('orders/o1').set({
      tableId: 't1', waiterId: 'w1', status: 'open', createdAt: null, updatedAt: null,
    })
    await adminFirestore().doc('orders/o1/items/item1').set({
      productId: 'bottled-beer', productNameSnapshot: 'Palackos sör',
      priceHufSnapshot: 800, quantity: 1, status: 'new', createdAt: null,
    })
    await signInAs('bartender')

    await callFn({ orderId: 'o1', itemId: 'item1' })

    const itemSnap = await adminFirestore().doc('orders/o1/items/item1').get()
    expect(itemSnap.data()?.status).toBe('ready')
    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBe(200)
  })

  it('concurrent calls — stock never goes negative', async () => {
    await adminFirestore().doc('ingredients/rum').set({
      name: 'White Rum', baseUnit: 'ml', currentAmount: 40, lowStockThreshold: 0, active: true,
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
    await adminFirestore().doc('orders/o1/items/item2').set({
      productId: 'mojito', productNameSnapshot: 'Mojito',
      priceHufSnapshot: 1500, quantity: 1, status: 'new', createdAt: null,
    })
    await signInAs('bartender')

    // Race two concurrent completions — exactly one must succeed, one must fail
    const results = await Promise.allSettled([
      callFn({ orderId: 'o1', itemId: 'item1' }),
      callFn({ orderId: 'o1', itemId: 'item2' }),
    ])

    const succeeded = results.filter((r) => r.status === 'fulfilled').length
    const failed = results.filter((r) => r.status === 'rejected').length
    expect(succeeded + failed).toBe(2)
    // At least one must succeed; the other may fail with insufficient stock
    expect(succeeded).toBeGreaterThanOrEqual(1)

    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBeGreaterThanOrEqual(0)
  })

  // ── the ledger ─────────────────────────────────────────────────────────────

  async function movements() {
    const snap = await adminFirestore().collection('stockMovements').get()
    return snap.docs.map((d) => d.data())
  }

  it('a sale appends exactly one ledger row, with the balance it wrote', async () => {
    await seedHappyPath()
    await signInAs('bartender')

    await callFn({ orderId: 'o1', itemId: 'item1' })

    const rows = await movements()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      ingredientId: 'rum',
      delta: -80,        // 40ml x 2
      balanceAfter: 120, // 200 - 80, and the ingredient doc agrees
      reason: 'sale',
      orderId: 'o1',
      orderItemId: 'item1',
      userId: 'test-bartender',
    })
    expect(rows[0]?.['createdAt']).toBeTruthy()

    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBe(rows[0]?.['balanceAfter'])
  })

  // Nothing moved, so there is no movement. A zero-delta row would be a lie
  // that also breaks sum(delta) == currentAmount as a meaningful check.
  it('a product without a recipe appends no ledger row at all', async () => {
    await adminFirestore().doc('orders/o1').set({
      tableId: 't1', waiterId: 'w1', status: 'open', createdAt: null, updatedAt: null,
    })
    await adminFirestore().doc('orders/o1/items/item1').set({
      productId: 'bottled-beer', productNameSnapshot: 'Palackos sör',
      priceHufSnapshot: 800, quantity: 1, status: 'new', createdAt: null,
    })
    await signInAs('bartender')

    await callFn({ orderId: 'o1', itemId: 'item1' })

    expect(await movements()).toHaveLength(0)
  })

  // The atomicity test: the ledger and the balance are written in one
  // transaction, so a refusal must leave neither behind.
  it('a refused sale leaves no ledger row and no change to the stock', async () => {
    await seedHappyPath()
    await adminFirestore().doc('ingredients/rum').update({ currentAmount: 30 })
    await signInAs('bartender')

    await expect(callFn({ orderId: 'o1', itemId: 'item1' })).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })

    expect(await movements()).toHaveLength(0)
    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBe(30)
  })

  it('an order that is no longer open cannot be completed', async () => {
    await seedHappyPath()
    await adminFirestore().doc('orders/o1').update({ status: 'closed' })
    await signInAs('bartender')

    await expect(callFn({ orderId: 'o1', itemId: 'item1' })).rejects.toMatchObject({
      code: 'functions/failed-precondition',
    })

    const rumSnap = await adminFirestore().doc('ingredients/rum').get()
    expect(rumSnap.data()?.currentAmount).toBe(200)
    const itemSnap = await adminFirestore().doc('orders/o1/items/item1').get()
    expect(itemSnap.data()?.status).toBe('new')
  })
})
