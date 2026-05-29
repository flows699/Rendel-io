/**
 * Firestore Security Rules tests.
 * Requires the Firestore emulator: firebase emulators:exec --only firestore "npm run test:rules"
 */
import * as fs from 'fs'
import * as path from 'path'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { afterAll, afterEach, beforeAll, describe, it } from 'vitest'

const PROJECT_ID = 'demo-rendel-io'
const RULES_PATH = path.resolve(__dirname, '../../firestore.rules')

let testEnv: RulesTestEnvironment

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(RULES_PATH, 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  })
})

afterEach(async () => {
  await testEnv.clearFirestore()
})

afterAll(async () => {
  await testEnv.cleanup()
})

// ── helpers ──────────────────────────────────────────────────────────────────

function ctx(role: 'admin' | 'bartender' | 'waiter') {
  return testEnv.authenticatedContext('user-' + role, { role })
}
const anon = () => testEnv.unauthenticatedContext()

// ── /users ───────────────────────────────────────────────────────────────────

describe('/users', () => {
  it('admin can read any user doc', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('users/user-waiter').set({ role: 'waiter' })
    })
    await assertSucceeds(ctx('admin').firestore().doc('users/user-waiter').get())
  })

  it('user can read own doc', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('users/user-waiter').set({ role: 'waiter' })
    })
    const waiterCtx = testEnv.authenticatedContext('user-waiter', { role: 'waiter' })
    await assertSucceeds(waiterCtx.firestore().doc('users/user-waiter').get())
  })

  it('waiter cannot read another user doc', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('users/other-user').set({ role: 'admin' })
    })
    await assertFails(ctx('waiter').firestore().doc('users/other-user').get())
  })

  it('nobody can write to /users directly', async () => {
    await assertFails(ctx('admin').firestore().doc('users/new-user').set({ role: 'waiter' }))
    await assertFails(ctx('waiter').firestore().doc('users/new-user').set({ role: 'waiter' }))
  })
})

// ── /tables ──────────────────────────────────────────────────────────────────

describe('/tables', () => {
  it('signed-in user can read tables', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('tables/t1').set({ number: 1, status: 'free' })
    })
    await assertSucceeds(ctx('waiter').firestore().doc('tables/t1').get())
    await assertSucceeds(ctx('bartender').firestore().doc('tables/t1').get())
  })

  it('anon cannot read tables', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('tables/t1').set({ number: 1 })
    })
    await assertFails(anon().firestore().doc('tables/t1').get())
  })

  it('admin can write tables', async () => {
    await assertSucceeds(
      ctx('admin').firestore().doc('tables/t1').set({ number: 1, status: 'free', capacity: 4 }),
    )
  })

  it('waiter cannot full-write tables', async () => {
    await assertFails(
      ctx('waiter').firestore().doc('tables/t1').set({ number: 1, status: 'occupied' }),
    )
  })

  it('waiter can flip status only', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('tables/t1').set({ number: 1, status: 'free', capacity: 4 })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('tables/t1').update({ status: 'occupied' }),
    )
  })

  it('bartender cannot update tables', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('tables/t1').set({ number: 1, status: 'free' })
    })
    await assertFails(ctx('bartender').firestore().doc('tables/t1').update({ status: 'occupied' }))
  })
})

// ── /products ─────────────────────────────────────────────────────────────────

describe('/products', () => {
  it('all signed-in roles can read products', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('products/p1').set({ name: 'Mojito', priceHuf: 1500 })
    })
    await assertSucceeds(ctx('waiter').firestore().doc('products/p1').get())
    await assertSucceeds(ctx('bartender').firestore().doc('products/p1').get())
    await assertSucceeds(ctx('admin').firestore().doc('products/p1').get())
  })

  it('only admin can write products', async () => {
    await assertSucceeds(
      ctx('admin').firestore().doc('products/p1').set({ name: 'Beer', priceHuf: 700 }),
    )
    await assertFails(
      ctx('waiter').firestore().doc('products/p1').set({ name: 'Beer', priceHuf: 700 }),
    )
  })
})

// ── /ingredients ──────────────────────────────────────────────────────────────

describe('/ingredients', () => {
  it('admin and bartender can read ingredients', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('ingredients/i1').set({ name: 'White rum', currentAmount: 500 })
    })
    await assertSucceeds(ctx('admin').firestore().doc('ingredients/i1').get())
    await assertSucceeds(ctx('bartender').firestore().doc('ingredients/i1').get())
  })

  it('waiter cannot read ingredients', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('ingredients/i1').set({ name: 'White rum' })
    })
    await assertFails(ctx('waiter').firestore().doc('ingredients/i1').get())
  })

  it('only admin can write ingredients (restock)', async () => {
    await assertSucceeds(
      ctx('admin').firestore().doc('ingredients/i1').set({ name: 'Rum', currentAmount: 1000 }),
    )
    await assertFails(
      ctx('bartender').firestore().doc('ingredients/i1').update({ currentAmount: 500 }),
    )
  })
})

// ── /recipes ──────────────────────────────────────────────────────────────────

describe('/recipes', () => {
  it('admin and bartender can read recipes', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('recipes/r1').set({ productId: 'p1', ingredients: [] })
    })
    await assertSucceeds(ctx('admin').firestore().doc('recipes/r1').get())
    await assertSucceeds(ctx('bartender').firestore().doc('recipes/r1').get())
  })

  it('waiter cannot read recipes', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('recipes/r1').set({ productId: 'p1', ingredients: [] })
    })
    await assertFails(ctx('waiter').firestore().doc('recipes/r1').get())
  })

  it('only admin can write recipes', async () => {
    await assertSucceeds(
      ctx('admin').firestore().doc('recipes/r1').set({ productId: 'p1', ingredients: [] }),
    )
    await assertFails(
      ctx('bartender').firestore().doc('recipes/r1').set({ productId: 'p1', ingredients: [] }),
    )
  })
})

// ── /orders ───────────────────────────────────────────────────────────────────

describe('/orders', () => {
  it('all signed-in can read orders', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1').set({ tableId: 't1', waiterId: 'w1', status: 'open' })
    })
    await assertSucceeds(ctx('waiter').firestore().doc('orders/o1').get())
    await assertSucceeds(ctx('bartender').firestore().doc('orders/o1').get())
  })

  it('waiter can create order with own uid', async () => {
    const waiterCtx = testEnv.authenticatedContext('user-waiter', { role: 'waiter' })
    await assertSucceeds(
      waiterCtx.firestore().doc('orders/o1').set({
        tableId: 't1',
        waiterId: 'user-waiter',
        status: 'open',
        totalHuf: 0,
        createdAt: null,
        updatedAt: null,
      }),
    )
  })

  it('waiter cannot create order with someone else uid', async () => {
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1').set({
        tableId: 't1',
        waiterId: 'other-uid',
        status: 'open',
        totalHuf: 0,
        createdAt: null,
        updatedAt: null,
      }),
    )
  })
})

// ── /orders/{id}/items ────────────────────────────────────────────────────────

describe('/orders/{id}/items', () => {
  beforeAll(async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1').set({ tableId: 't1', waiterId: 'w1', status: 'open' })
    })
  })

  it('all signed-in can read items', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/item1').set({ status: 'new', productId: 'p1' })
    })
    await assertSucceeds(ctx('bartender').firestore().doc('orders/o1/items/item1').get())
  })

  it('waiter can create items', async () => {
    await assertSucceeds(
      ctx('waiter').firestore().doc('orders/o1/items/item1').set({
        productId: 'p1',
        productNameSnapshot: 'Beer',
        priceHufSnapshot: 700,
        quantity: 1,
        status: 'new',
        createdAt: null,
      }),
    )
  })

  it('bartender cannot directly set status to ready', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore()
        .doc('orders/o1/items/item1')
        .set({ status: 'new', productId: 'p1', priceHufSnapshot: 700, quantity: 1, productNameSnapshot: 'Beer', createdAt: null })
    })
    await assertFails(
      ctx('bartender').firestore().doc('orders/o1/items/item1').update({ status: 'ready' }),
    )
  })

  it('bartender can move item to in_progress', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/item2').set({ status: 'new' })
    })
    await assertSucceeds(
      ctx('bartender').firestore().doc('orders/o1/items/item2').update({ status: 'in_progress' }),
    )
  })

  it('admin can move item to in_progress (ops override)', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/item4').set({ status: 'new' })
    })
    await assertSucceeds(
      ctx('admin').firestore().doc('orders/o1/items/item4').update({ status: 'in_progress' }),
    )
  })

  it('admin cannot directly set status to ready (must use Cloud Function)', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/item5').set({ status: 'new' })
    })
    await assertFails(
      ctx('admin').firestore().doc('orders/o1/items/item5').update({ status: 'ready' }),
    )
  })

  it('waiter can mark ready item as served', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/item3').set({ status: 'ready' })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('orders/o1/items/item3').update({ status: 'served' }),
    )
  })
})

// ── collectionGroup('items') — Kanban board query ────────────────────────────

describe("collectionGroup('items')", () => {
  it('all signed-in roles can query items across orders', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/item1').set({ status: 'new' })
    })
    const q = ctx('admin').firestore().collectionGroup('items')
    await assertSucceeds(q.get())
    await assertSucceeds(ctx('bartender').firestore().collectionGroup('items').get())
    await assertSucceeds(ctx('waiter').firestore().collectionGroup('items').get())
  })

  it('anon cannot query collectionGroup items', async () => {
    await assertFails(anon().firestore().collectionGroup('items').get())
  })
})

// ── /bills ────────────────────────────────────────────────────────────────────

describe('/bills', () => {
  it('all signed-in can read bills', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/b1').set({ orderId: 'o1', paid: false })
    })
    await assertSucceeds(ctx('waiter').firestore().doc('bills/b1').get())
    await assertSucceeds(ctx('bartender').firestore().doc('bills/b1').get())
  })

  it('waiter and admin can create bills', async () => {
    await assertSucceeds(
      ctx('waiter').firestore().doc('bills/b1').set({ orderId: 'o1', paid: false, totalHuf: 0, tableId: 't1', itemIds: [], createdAt: null }),
    )
    await assertSucceeds(
      ctx('admin').firestore().doc('bills/b2').set({ orderId: 'o1', paid: false, totalHuf: 0, tableId: 't1', itemIds: [], createdAt: null }),
    )
  })

  it('bartender cannot create bills', async () => {
    await assertFails(
      ctx('bartender').firestore().doc('bills/b3').set({ orderId: 'o1', paid: false }),
    )
  })

  it('nobody can delete bills', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/b1').set({ orderId: 'o1', paid: false })
    })
    await assertFails(ctx('admin').firestore().doc('bills/b1').delete())
    await assertFails(ctx('waiter').firestore().doc('bills/b1').delete())
  })
})
