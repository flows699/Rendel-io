/**
 * Integration tests for the adjustStock Cloud Function — the only way stock is
 * written by hand.
 * Requires Firebase emulators: firebase emulators:exec --only auth,firestore,functions "npm run test:integration"
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithCustomToken, signOut } from 'firebase/auth'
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

const clientApp = initializeApp(
  { projectId: PROJECT_ID, apiKey: 'fake-api-key' },
  'adjust-stock-test',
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

async function clearEmulatorData() {
  const batch = adminFirestore().batch()
  for (const col of ['ingredients', 'stockMovements']) {
    const snap = await adminFirestore().collection(col).get()
    snap.docs.forEach((d) => batch.delete(d.ref))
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

describe('adjustStock', () => {
  const callFn = httpsCallable(functions, 'adjustStock')

  async function seedRum(overrides: Record<string, unknown> = {}) {
    await adminFirestore().doc('ingredients/rum').set({
      name: 'White Rum',
      baseUnit: 'ml',
      currentAmount: 2000,
      lowStockThreshold: 200,
      active: true,
      ...overrides,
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

  // ── happy paths ────────────────────────────────────────────────────────────

  it('a refill raises the stock and appends one row', async () => {
    await seedRum()
    await signInAs('admin')

    const res = await callFn({ ingredientId: 'rum', delta: 500, reason: 'refill' })
    expect((res.data as { balanceAfter: number }).balanceAfter).toBe(2500)

    expect(await stock()).toBe(2500)
    const rows = await movements()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      ingredientId: 'rum',
      delta: 500,
      balanceAfter: 2500,
      reason: 'refill',
      userId: 'test-admin',
    })
    // No order context on a manual adjustment.
    expect(rows[0]?.['orderId']).toBeUndefined()
    expect(rows[0]?.['note']).toBeUndefined()
  })

  it('waste lowers the stock', async () => {
    await seedRum()
    await signInAs('admin')

    await callFn({ ingredientId: 'rum', delta: -40, reason: 'waste' })

    expect(await stock()).toBe(1960)
    expect((await movements())[0]).toMatchObject({ delta: -40, reason: 'waste' })
  })

  it('a correction carries its note into the ledger', async () => {
    await seedRum()
    await signInAs('admin')

    await callFn({
      ingredientId: 'rum',
      delta: -35,
      reason: 'correction',
      note: 'leltár-eltérés',
    })

    expect((await movements())[0]).toMatchObject({
      delta: -35,
      reason: 'correction',
      note: 'leltár-eltérés',
    })
  })

  // ── authorisation ──────────────────────────────────────────────────────────

  it('a bartender is denied — topping up and hiding a shortfall are the same button', async () => {
    await seedRum()
    await signInAs('bartender')

    await expect(callFn({ ingredientId: 'rum', delta: 500, reason: 'refill' })).rejects.toMatchObject(
      { code: 'functions/permission-denied' },
    )
    expect(await movements()).toHaveLength(0)
  })

  it('a waiter is denied', async () => {
    await seedRum()
    await signInAs('waiter')

    await expect(callFn({ ingredientId: 'rum', delta: 500, reason: 'refill' })).rejects.toMatchObject(
      { code: 'functions/permission-denied' },
    )
  })

  it('an unauthenticated caller is refused', async () => {
    await seedRum()
    await signOut(auth)

    await expect(callFn({ ingredientId: 'rum', delta: 500, reason: 'refill' })).rejects.toMatchObject(
      { code: 'functions/unauthenticated' },
    )
  })

  // ── input validation ───────────────────────────────────────────────────────

  it('a fractional delta is invalid', async () => {
    await seedRum()
    await signInAs('admin')

    await expect(
      callFn({ ingredientId: 'rum', delta: 0.5, reason: 'refill' }),
    ).rejects.toMatchObject({ code: 'functions/invalid-argument' })
    expect(await stock()).toBe(2000)
  })

  it('a zero delta is invalid — a movement that moved nothing is not a movement', async () => {
    await seedRum()
    await signInAs('admin')

    await expect(callFn({ ingredientId: 'rum', delta: 0, reason: 'refill' })).rejects.toMatchObject({
      code: 'functions/invalid-argument',
    })
  })

  it('a delta above the single-adjustment limit is refused', async () => {
    await seedRum()
    await signInAs('admin')

    // A mistyped 500000000 used to land in currentAmount permanently.
    await expect(
      callFn({ ingredientId: 'rum', delta: 500_000_000, reason: 'refill' }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })
    expect(await stock()).toBe(2000)
    expect(await movements()).toHaveLength(0)
  })

  it('a refill with a negative delta is refused — the reason would read as a lie', async () => {
    await seedRum()
    await signInAs('admin')

    await expect(
      callFn({ ingredientId: 'rum', delta: -500, reason: 'refill' }),
    ).rejects.toMatchObject({ code: 'functions/invalid-argument' })
  })

  it("the order functions' reasons cannot be written by hand", async () => {
    await seedRum()
    await signInAs('admin')

    await expect(callFn({ ingredientId: 'rum', delta: -80, reason: 'sale' })).rejects.toMatchObject({
      code: 'functions/invalid-argument',
    })
  })

  // ── domain failures ────────────────────────────────────────────────────────

  it('an unknown ingredient is not-found', async () => {
    await signInAs('admin')

    await expect(
      callFn({ ingredientId: 'nonexistent', delta: 100, reason: 'refill' }),
    ).rejects.toMatchObject({ code: 'functions/not-found' })
  })

  it('a soft-deleted ingredient is refused — its ledger would be unreachable', async () => {
    await seedRum({ active: false })
    await signInAs('admin')

    await expect(
      callFn({ ingredientId: 'rum', delta: 100, reason: 'refill' }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })
    expect(await movements()).toHaveLength(0)
  })

  it('taking more than there is leaves no row and no change', async () => {
    await seedRum({ currentAmount: 30 })
    await signInAs('admin')

    await expect(
      callFn({ ingredientId: 'rum', delta: -31, reason: 'waste' }),
    ).rejects.toMatchObject({ code: 'functions/failed-precondition' })

    expect(await stock()).toBe(30)
    expect(await movements()).toHaveLength(0)
  })

  it('emptying the stock to exactly zero is allowed', async () => {
    await seedRum({ currentAmount: 30 })
    await signInAs('admin')

    await callFn({ ingredientId: 'rum', delta: -30, reason: 'waste' })

    expect(await stock()).toBe(0)
    expect((await movements())[0]).toMatchObject({ balanceAfter: 0 })
  })
})
