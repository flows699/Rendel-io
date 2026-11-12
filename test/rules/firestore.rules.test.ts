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
import { deleteField, serverTimestamp } from 'firebase/firestore'
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from 'vitest'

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

  it('waiter cannot set status to reserved', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('tables/t1').set({ number: 1, status: 'free', capacity: 4 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('tables/t1').update({ status: 'reserved' }),
    )
  })

  it('waiter cannot set an arbitrary status value', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('tables/t1').set({ number: 1, status: 'free', capacity: 4 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('tables/t1').update({ status: 'garbage' }),
    )
  })

  it('waiter can flip status back to free', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('tables/t1').set({ number: 1, status: 'occupied', capacity: 4 })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('tables/t1').update({ status: 'free' }),
    )
  })

  it('waiter can free a table and clear its reservation in one write', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('tables/t1').set({
        number: 1,
        capacity: 4,
        status: 'occupied',
        reservation: { guestName: 'Teszt Elek', time: null },
      })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('tables/t1').update({ status: 'free', reservation: null }),
    )
  })

  it('waiter cannot write a non-null reservation', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('tables/t1').set({ number: 1, capacity: 4, status: 'free', reservation: null })
    })
    await assertFails(
      ctx('waiter').firestore().doc('tables/t1').update({
        status: 'occupied',
        reservation: { guestName: 'Hamis Foglalás', time: null },
      }),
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

  // An ingredient is created empty and filled through adjustStock, which
  // writes a ledger row beside the balance. This used to be
  // `allow write: if isRole('admin')` with nothing pinned, so the two deny
  // cases below were both legal — an admin could mint stock straight from the
  // devtools console and the ledger would never know.
  it('admin creates an ingredient at zero stock', async () => {
    await assertSucceeds(
      ctx('admin').firestore().doc('ingredients/i1').set({
        name: 'Rum', baseUnit: 'ml', currentAmount: 0, lowStockThreshold: 200, active: true,
      }),
    )
  })

  it('admin cannot create an ingredient that already has stock', async () => {
    await assertFails(
      ctx('admin').firestore().doc('ingredients/i1').set({
        name: 'Rum', baseUnit: 'ml', currentAmount: 1000, lowStockThreshold: 200, active: true,
      }),
    )
  })

  it('admin edits the descriptive fields', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('ingredients/i1').set({
        name: 'Rum', baseUnit: 'ml', currentAmount: 500, lowStockThreshold: 200, active: true,
      })
    })
    await assertSucceeds(
      ctx('admin').firestore().doc('ingredients/i1').update({
        name: 'White rum', lowStockThreshold: 300,
      }),
    )
  })

  it('nobody writes currentAmount from the client — the ledger is the only way in', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('ingredients/i1').set({
        name: 'Rum', baseUnit: 'ml', currentAmount: 500, lowStockThreshold: 200, active: true,
      })
    })
    await assertFails(
      ctx('admin').firestore().doc('ingredients/i1').update({ currentAmount: 9999 }),
    )
  })

  it('a fractional threshold is refused', async () => {
    await assertFails(
      ctx('admin').firestore().doc('ingredients/i1').set({
        name: 'Rum', baseUnit: 'ml', currentAmount: 0, lowStockThreshold: 0.5, active: true,
      }),
    )
  })

  it('soft delete is allowed, hard delete is not', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('ingredients/i1').set({
        name: 'Rum', baseUnit: 'ml', currentAmount: 500, lowStockThreshold: 200, active: true,
      })
    })
    await assertSucceeds(ctx('admin').firestore().doc('ingredients/i1').update({ active: false }))
    // A recipe may still reference it; it must not be able to vanish.
    await assertFails(ctx('admin').firestore().doc('ingredients/i1').delete())
  })

  it('bartender cannot write ingredients at all', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('ingredients/i1').set({
        name: 'Rum', baseUnit: 'ml', currentAmount: 500, lowStockThreshold: 200, active: true,
      })
    })
    await assertFails(
      ctx('bartender').firestore().doc('ingredients/i1').update({ currentAmount: 500 }),
    )
    await assertFails(ctx('bartender').firestore().doc('ingredients/i1').update({ name: 'Gin' }))
  })
})

// ── /stockMovements ───────────────────────────────────────────────────────────

describe('/stockMovements', () => {
  const row = {
    ingredientId: 'i1',
    delta: -80,
    balanceAfter: 420,
    reason: 'sale',
    userId: 'u1',
    createdAt: null,
  }

  async function seedRow() {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('stockMovements/m1').set(row)
    })
  }

  it('admin reads the ledger', async () => {
    await seedRow()
    await assertSucceeds(ctx('admin').firestore().doc('stockMovements/m1').get())
  })

  it('bartender cannot read it — the bar has no history view', async () => {
    await seedRow()
    await assertFails(ctx('bartender').firestore().doc('stockMovements/m1').get())
  })

  it('waiter cannot read it', async () => {
    await seedRow()
    await assertFails(ctx('waiter').firestore().doc('stockMovements/m1').get())
  })

  it('anonymous cannot read it', async () => {
    await seedRow()
    await assertFails(anon().firestore().doc('stockMovements/m1').get())
  })

  it('nobody creates a row from the client, not even an admin', async () => {
    await assertFails(ctx('admin').firestore().doc('stockMovements/m2').set(row))
    await assertFails(ctx('bartender').firestore().doc('stockMovements/m2').set(row))
  })

  it('the ledger is append-only: no update', async () => {
    await seedRow()
    await assertFails(ctx('admin').firestore().doc('stockMovements/m1').update({ delta: 0 }))
  })

  it('the ledger is append-only: no delete', async () => {
    await seedRow()
    await assertFails(ctx('admin').firestore().doc('stockMovements/m1').delete())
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

  // Order creation moved into the openOrder Cloud Function: the "does this
  // table already have an open order?" query has to run inside the same
  // transaction, which the client SDK cannot do. Nobody creates one directly
  // any more — not even with their own uid.
  it('nobody can create an order directly, not even with their own uid', async () => {
    const waiterCtx = testEnv.authenticatedContext('user-waiter', { role: 'waiter' })
    await assertFails(
      waiterCtx.firestore().doc('orders/o1').set({
        tableId: 't1',
        waiterId: 'user-waiter',
        status: 'open',
        createdAt: null,
        updatedAt: null,
      }),
    )
    await assertFails(
      ctx('admin').firestore().doc('orders/o2').set({
        tableId: 't1',
        waiterId: 'user-admin',
        status: 'open',
        createdAt: null,
        updatedAt: null,
      }),
    )
  })

  it('waiter can close an order', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1').set({ tableId: 't1', waiterId: 'w1', status: 'open' })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('orders/o1').update({ status: 'closed', updatedAt: null }),
    )
  })

  it('waiter cannot reopen a closed order', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1').set({ tableId: 't1', waiterId: 'w1', status: 'closed' })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1').update({ status: 'open', updatedAt: null }),
    )
  })

  it('waiter cannot reassign an order to another waiter', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1').set({ tableId: 't1', waiterId: 'w1', status: 'open' })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1').update({ waiterId: 'user-waiter' }),
    )
  })

  it('waiter cannot move an order to another table', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1').set({ tableId: 't1', waiterId: 'w1', status: 'open' })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1').update({ tableId: 't2' }),
    )
  })

  it('waiter cannot set an invalid order status', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1').set({ tableId: 't1', waiterId: 'w1', status: 'open' })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1').update({ status: 'paid' }),
    )
  })

  it('bartender cannot update an order header', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1').set({ tableId: 't1', waiterId: 'w1', status: 'open' })
    })
    await assertFails(
      ctx('bartender').firestore().doc('orders/o1').update({ status: 'closed', updatedAt: null }),
    )
  })
})

// ── /orders/{id}/items ────────────────────────────────────────────────────────

describe('/orders/{id}/items', () => {
  // beforeEach, not beforeAll: the global afterEach clears Firestore, and the
  // item create rule reads the parent order.
  beforeEach(async () => {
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

  it('waiter cannot create an item on a closed order', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1').set({ tableId: 't1', waiterId: 'w1', status: 'closed' })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/late').set({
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

  it('bartender can move an in_progress item back to new', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/item2b').set({ status: 'in_progress' })
    })
    await assertSucceeds(
      ctx('bartender').firestore().doc('orders/o1/items/item2b').update({ status: 'new' }),
    )
  })

  it('bartender cannot move an in_progress item to ready', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/item2c').set({ status: 'in_progress' })
    })
    await assertFails(
      ctx('bartender').firestore().doc('orders/o1/items/item2c').update({ status: 'ready' }),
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

  // ── a 'new' item's editable surface ──────────────────────────────────────
  //
  // A waiter adjusts quantity or cancels a line before the bar picks it up.
  // Nothing else on the doc may move: completeOrderItem multiplies the recipe
  // amount by `quantity`, so a negative or fractional quantity would turn a
  // stock deduction into a stock *increase*, and re-pointing productId would
  // deduct a cheap drink's ingredients while billing an expensive one.

  it('waiter can adjust the quantity of a new item', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/newq1').set({ status: 'new', quantity: 1 })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('orders/o1/items/newq1').update({ quantity: 3 }),
    )
  })

  it('waiter can cancel a new item', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/newq2').set({ status: 'new', quantity: 1 })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('orders/o1/items/newq2').update({ status: 'cancelled' }),
    )
  })

  it('waiter cannot set a negative quantity on a new item (stock inflation)', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/newq3').set({ status: 'new', quantity: 1 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/newq3').update({ quantity: -100 }),
    )
  })

  it('waiter cannot set a zero quantity on a new item', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/newq4').set({ status: 'new', quantity: 1 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/newq4').update({ quantity: 0 }),
    )
  })

  it('waiter cannot set a fractional quantity on a new item', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/newq5').set({ status: 'new', quantity: 1 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/newq5').update({ quantity: 1.5 }),
    )
  })

  it('waiter cannot re-point productId on a new item', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore()
        .doc('orders/o1/items/newq6')
        .set({ status: 'new', quantity: 1, productId: 'cheap', priceHufSnapshot: 700 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/newq6').update({ productId: 'expensive' }),
    )
  })

  it('waiter cannot rewrite priceHufSnapshot on a new item', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore()
        .doc('orders/o1/items/newq7')
        .set({ status: 'new', quantity: 1, productId: 'p1', priceHufSnapshot: 700 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/newq7').update({ priceHufSnapshot: 1 }),
    )
  })

  it('waiter cannot attach a billId to a new item', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/newq8').set({ status: 'new', quantity: 1 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/newq8').update({ billId: 'b1' }),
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

  it('waiter cannot rewrite priceHufSnapshot while marking served', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore()
        .doc('orders/o1/items/item3b')
        .set({ status: 'ready', quantity: 2, priceHufSnapshot: 700 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/item3b').update({ status: 'served', priceHufSnapshot: 1 }),
    )
  })

  // ── per-unit bill splitting: shrinking quantity + billId on served items ──
  //
  // createBill/releaseBill (src/features/billing/api.ts) never write billId and
  // quantity in the same call — attach (billId-only), shrink (quantity-only, while
  // still unbilled) and detach (billId-only, clearing) are three separate rule
  // branches. A doc that already carries billId is frozen: its quantity can never
  // be touched again, so a bill's totalHuf can never drift from the docs it cites.

  it('waiter can attach an unbilled served item to a bill that lists it (billId-only)', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/bill-real').set({ orderId: 'o1', itemIds: ['split1'], paid: false })
      await env.firestore().doc('orders/o1/items/split1').set({ status: 'served', quantity: 3 })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('orders/o1/items/split1').update({ billId: 'bill-real' }),
    )
  })

  it('waiter cannot attach a served item to a nonexistent bill', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/split1x').set({ status: 'served', quantity: 3 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/split1x').update({ billId: 'bill-x' }),
    )
  })

  it('waiter cannot attach a served item to a bill that does not list it', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/bill-other').set({ orderId: 'o1', itemIds: ['someone-else'], paid: false })
      await env.firestore().doc('orders/o1/items/split1y').set({ status: 'served', quantity: 3 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/split1y').update({ billId: 'bill-other' }),
    )
  })

  it("waiter cannot attach a served item to another order's bill", async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/bill-o2').set({ orderId: 'o2', itemIds: ['split1z'], paid: false })
      await env.firestore().doc('orders/o1/items/split1z').set({ status: 'served', quantity: 3 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/split1z').update({ billId: 'bill-o2' }),
    )
  })

  it('waiter can shrink the unbilled remainder left behind by a partial split', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/split1b').set({ status: 'served', quantity: 3 })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('orders/o1/items/split1b').update({ quantity: 1 }),
    )
  })

  it('waiter cannot shrink quantity on an item that already has a billId (frozen once billed)', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/split1c').set({
        status: 'served',
        quantity: 3,
        billId: 'bill-x',
      })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/split1c').update({ quantity: 1 }),
    )
  })

  it('waiter can clear billId when the referenced bill is unpaid (feloldás)', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/bill-x').set({ orderId: 'o1', paid: false })
      await env.firestore().doc('orders/o1/items/split2').set({
        status: 'served',
        quantity: 2,
        billId: 'bill-x',
      })
    })
    await assertSucceeds(
      ctx('waiter')
        .firestore()
        .doc('orders/o1/items/split2')
        .update({ billId: deleteField() }),
    )
  })

  it('waiter cannot clear billId when the referenced bill is paid', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/bill-paid').set({ orderId: 'o1', paid: true })
      await env.firestore().doc('orders/o1/items/split2b').set({
        status: 'served',
        quantity: 2,
        billId: 'bill-paid',
      })
    })
    await assertFails(
      ctx('waiter')
        .firestore()
        .doc('orders/o1/items/split2b')
        .update({ billId: deleteField() }),
    )
  })

  it('waiter cannot grow quantity on a served item', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/split3').set({ status: 'served', quantity: 2 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/split3').update({ quantity: 3 }),
    )
  })

  it('waiter cannot shrink quantity to zero', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/split3b').set({ status: 'served', quantity: 2 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/split3b').update({ quantity: 0 }),
    )
  })

  it('waiter cannot change priceHufSnapshot while splitting', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/split4').set({
        status: 'served',
        quantity: 3,
        priceHufSnapshot: 700,
      })
    })
    await assertFails(
      ctx('waiter')
        .firestore()
        .doc('orders/o1/items/split4')
        .update({ quantity: 1, priceHufSnapshot: 100 }),
    )
  })

  it('waiter cannot re-point billId from one bill straight to another in one write', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/split4b').set({
        status: 'served',
        quantity: 2,
        billId: 'bill-a',
      })
    })
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/split4b').update({ billId: 'bill-b' }),
    )
  })

  it('bartender cannot split a served item', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('orders/o1/items/split5').set({ status: 'served', quantity: 2 })
    })
    await assertFails(
      ctx('bartender').firestore().doc('orders/o1/items/split5').update({ quantity: 1 }),
    )
  })

  it('waiter can create a served item with a positive price/quantity (from a split)', async () => {
    await assertSucceeds(
      ctx('waiter').firestore().doc('orders/o1/items/newsplit').set({
        productId: 'p1',
        productNameSnapshot: 'Beer',
        priceHufSnapshot: 700,
        quantity: 2,
        status: 'served',
        createdAt: null,
      }),
    )
  })

  it('waiter can create a split-off item already billed to a bill that lists it', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/bill-split').set({ orderId: 'o1', itemIds: ['newsplit2'], paid: false })
    })
    await assertSucceeds(
      ctx('waiter').firestore().doc('orders/o1/items/newsplit2').set({
        productId: 'p1',
        priceHufSnapshot: 700,
        quantity: 1,
        status: 'served',
        billId: 'bill-split',
      }),
    )
  })

  it('waiter cannot create an item billed to a nonexistent bill', async () => {
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/newsplit3').set({
        productId: 'p1',
        priceHufSnapshot: 700,
        quantity: 1,
        status: 'served',
        billId: 'bill-ghost',
      }),
    )
  })

  it('cannot create an item with zero quantity or non-positive price', async () => {
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/bad1').set({
        productId: 'p1',
        priceHufSnapshot: 700,
        quantity: 0,
        status: 'new',
      }),
    )
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/bad2').set({
        productId: 'p1',
        priceHufSnapshot: 0,
        quantity: 1,
        status: 'new',
      }),
    )
  })

  it('cannot create an item directly in ready/in_progress status', async () => {
    await assertFails(
      ctx('waiter').firestore().doc('orders/o1/items/bad3').set({
        productId: 'p1',
        priceHufSnapshot: 700,
        quantity: 1,
        status: 'ready',
      }),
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

describe('/settings', () => {
  it('every signed-in role can read the EUR rate', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('settings/general').set({ eurRateHuf: 400, updatedAt: null })
    })
    for (const role of ['admin', 'bartender', 'waiter'] as const) {
      await assertSucceeds(ctx(role).firestore().doc('settings/general').get())
    }
  })

  it('admin can set the EUR rate', async () => {
    await assertSucceeds(
      ctx('admin').firestore().doc('settings/general').set({ eurRateHuf: 410, updatedAt: null }),
    )
  })

  it('waiter and bartender cannot set the EUR rate', async () => {
    await assertFails(
      ctx('waiter').firestore().doc('settings/general').set({ eurRateHuf: 1, updatedAt: null }),
    )
    await assertFails(
      ctx('bartender').firestore().doc('settings/general').set({ eurRateHuf: 1, updatedAt: null }),
    )
  })
})

describe('/bills', () => {
  /** The exact shape createBill writes — the rules now pin it key by key. */
  function newBill(overrides: Record<string, unknown> = {}) {
    return {
      tableId: 't1',
      orderId: 'o1',
      itemIds: ['i1'],
      totalHuf: 1000,
      tipHuf: 0,
      paid: false,
      paidAt: null,
      createdAt: serverTimestamp(),
      ...overrides,
    }
  }

  it('all signed-in can read bills', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/b1').set({ orderId: 'o1', paid: false })
    })
    await assertSucceeds(ctx('waiter').firestore().doc('bills/b1').get())
    await assertSucceeds(ctx('bartender').firestore().doc('bills/b1').get())
  })

  it('waiter and admin can create bills', async () => {
    await assertSucceeds(ctx('waiter').firestore().doc('bills/b1').set(newBill()))
    await assertSucceeds(ctx('admin').firestore().doc('bills/b2').set(newBill()))
  })

  it('bartender cannot create bills', async () => {
    await assertFails(ctx('bartender').firestore().doc('bills/b3').set(newBill()))
  })

  it('a bill cannot be created already paid', async () => {
    await assertFails(
      ctx('waiter').firestore().doc('bills/b1').set(newBill({ paid: true })),
    )
  })

  it('totalHuf must be a non-negative integer', async () => {
    await assertFails(ctx('waiter').firestore().doc('bills/b1').set(newBill({ totalHuf: -500 })))
    await assertFails(ctx('waiter').firestore().doc('bills/b2').set(newBill({ totalHuf: 1000.5 })))
    await assertFails(ctx('waiter').firestore().doc('bills/b3').set(newBill({ totalHuf: '1000' })))
  })

  it('a bill cannot be created with a tip already on it', async () => {
    await assertFails(ctx('waiter').firestore().doc('bills/b1').set(newBill({ tipHuf: 500 })))
  })

  it('a bill cannot be created with payment fields', async () => {
    await assertFails(
      ctx('waiter').firestore().doc('bills/b1').set(
        newBill({ paymentCurrency: 'EUR', paidAmountMinor: 250, eurRateHuf: 400 }),
      ),
    )
  })

  // The "timestamps come from the server" rule, actually enforced rather than
  // trusted: request.time is the server's clock at evaluation, so only a
  // serverTimestamp() sentinel can equal it.
  it('createdAt must be the server timestamp, not a client-chosen one', async () => {
    await assertFails(
      ctx('waiter').firestore().doc('bills/b1').set(newBill({ createdAt: new Date(2020, 0, 1) })),
    )
    await assertFails(ctx('waiter').firestore().doc('bills/b2').set(newBill({ createdAt: null })))
  })

  it('waiter and admin can delete an unpaid bill (releasing a bad split)', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/b1').set({ orderId: 'o1', paid: false })
      await env.firestore().doc('bills/b2').set({ orderId: 'o1', paid: false })
    })
    await assertSucceeds(ctx('waiter').firestore().doc('bills/b1').delete())
    await assertSucceeds(ctx('admin').firestore().doc('bills/b2').delete())
  })

  it('nobody can delete a paid bill', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/b1').set({ orderId: 'o1', paid: true })
    })
    await assertFails(ctx('admin').firestore().doc('bills/b1').delete())
    await assertFails(ctx('waiter').firestore().doc('bills/b1').delete())
  })

  // Settlement moved into the settleBill Cloud Function, because deciding
  // whether every *other* bill of the order is paid needs a query inside the
  // transaction. No client role may touch a bill's fields any more — which is
  // what makes "a paid bill cannot be forged from the client" literally true.
  it('no role can mark a bill paid from the client', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/b1').set({ orderId: 'o1', paid: false, totalHuf: 1000 })
    })
    for (const role of ['waiter', 'admin', 'bartender'] as const) {
      await assertFails(
        ctx(role).firestore().doc('bills/b1').update({ paid: true, tipHuf: 100 }),
      )
    }
  })

  it('no role can record a payment from the client', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/b1').set({ orderId: 'o1', paid: false, totalHuf: 1000 })
    })
    await assertFails(
      ctx('waiter').firestore().doc('bills/b1').update({
        paid: true,
        tipHuf: 0,
        paymentCurrency: 'EUR',
        paidAmountMinor: 250,
        eurRateHuf: 400,
      }),
    )
  })

  it('nobody can update a paid bill', async () => {
    await testEnv.withSecurityRulesDisabled(async (env) => {
      await env.firestore().doc('bills/b1').set({ orderId: 'o1', paid: true, totalHuf: 1000 })
    })
    await assertFails(ctx('waiter').firestore().doc('bills/b1').update({ tipHuf: 200 }))
    await assertFails(ctx('admin').firestore().doc('bills/b1').update({ tipHuf: 200 }))
  })
})
