// Run with: npm run seed
// Requires both emulators to be running: npm run emulators
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'

const app = initializeApp({ projectId: 'rendel-io' })
const auth = getAuth(app)
const db = getFirestore(app)

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

const USERS = [
  { email: 'admin@rendel.io', password: 'Admin123#', displayName: 'Adminisztrátor', role: 'admin' },
  { email: 'barpultos@rendel.io', password: 'Barman123#', displayName: 'Bárpultos Béla', role: 'bartender' },
  { email: 'pincer@rendel.io', password: 'Pincer123#', displayName: 'Pincér Péter', role: 'waiter' },
] as const

async function seedUsers(): Promise<Record<string, string>> {
  const uids: Record<string, string> = {}
  for (const u of USERS) {
    let uid: string
    try {
      const existing = await auth.getUserByEmail(u.email)
      uid = existing.uid
      console.log(`  skip (exists): ${u.email}`)
    } catch {
      const created = await auth.createUser({
        email: u.email,
        password: u.password,
        displayName: u.displayName,
      })
      uid = created.uid
      console.log(`  created: ${u.email} (${uid})`)
    }
    await auth.setCustomUserClaims(uid, { role: u.role })
    await db.collection('users').doc(uid).set({
      uid,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
    })
    uids[u.role] = uid
  }
  return uids
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

// Floor plan geometry: logical 1000×700 canvas (px).
// shape defaults to 'rect' in the UI if omitted, but we set it explicitly here.
const TABLES = [
  { id: 'table-1', number: 1, capacity: 2, status: 'occupied', shape: 'rect',   x: 30,  y: 30,  width: 90,  height: 90  },
  { id: 'table-2', number: 2, capacity: 2, status: 'free',     shape: 'circle', x: 160, y: 30,  width: 90,  height: 90  },
  { id: 'table-3', number: 3, capacity: 4, status: 'occupied', shape: 'rect',   x: 290, y: 30,  width: 110, height: 90  },
  { id: 'table-4', number: 4, capacity: 4, status: 'free',     shape: 'rect',   x: 440, y: 30,  width: 110, height: 90  },
  { id: 'table-5', number: 5, capacity: 4, status: 'occupied', shape: 'circle', x: 590, y: 30,  width: 100, height: 100 },
  { id: 'table-6', number: 6, capacity: 6, status: 'reserved', shape: 'rect',   x: 30,  y: 180, width: 130, height: 100,
    reservation: { guestName: 'Kovács Péter', time: Timestamp.fromDate(new Date('2026-05-29T19:00:00')), phone: '+36 30 123 4567' } },
  { id: 'table-7', number: 7, capacity: 6, status: 'free',     shape: 'rect',   x: 200, y: 180, width: 130, height: 100 },
  { id: 'table-8', number: 8, capacity: 8, status: 'free',     shape: 'rect',   x: 370, y: 180, width: 150, height: 110 },
]

async function seedTables() {
  for (const t of TABLES) {
    const { id, ...data } = t
    await db.collection('tables').doc(id).set(data)
    console.log(`  table ${t.number} (${t.status})`)
  }
}

// ---------------------------------------------------------------------------
// Ingredients
// ---------------------------------------------------------------------------

const INGREDIENTS = [
  { id: 'ing-feher-rum',      name: 'Fehér rum',         baseUnit: 'ml',    currentAmount: 2000, lowStockThreshold: 200, active: true },
  { id: 'ing-lime',           name: 'Lime',              baseUnit: 'piece', currentAmount: 50,   lowStockThreshold: 5,   active: true },
  { id: 'ing-menta',          name: 'Menta',             baseUnit: 'g',     currentAmount: 200,  lowStockThreshold: 20,  active: true },
  { id: 'ing-cukorszirup',    name: 'Cukorszirup',       baseUnit: 'ml',    currentAmount: 1000, lowStockThreshold: 100, active: true },
  { id: 'ing-szensavas-viz',  name: 'Szénsavas víz',     baseUnit: 'ml',    currentAmount: 5000, lowStockThreshold: 500, active: true },
  { id: 'ing-ananasle',       name: 'Ananáslé',          baseUnit: 'ml',    currentAmount: 1000, lowStockThreshold: 200, active: true },
  { id: 'ing-kokuszkrem',     name: 'Kókuszkrém',        baseUnit: 'ml',    currentAmount: 500,  lowStockThreshold: 100, active: true },
  { id: 'ing-aperol',         name: 'Aperol',            baseUnit: 'ml',    currentAmount: 700,  lowStockThreshold: 100, active: true },
  { id: 'ing-prosecco',       name: 'Prosecco',          baseUnit: 'ml',    currentAmount: 750,  lowStockThreshold: 200, active: true },
  { id: 'ing-narancs',        name: 'Narancs',           baseUnit: 'piece', currentAmount: 20,   lowStockThreshold: 5,   active: true },
  { id: 'ing-vodka',          name: 'Vodka',             baseUnit: 'ml',    currentAmount: 700,  lowStockThreshold: 100, active: true },
  { id: 'ing-vörösáfonyale',  name: 'Vörösáfonyalé',     baseUnit: 'ml',    currentAmount: 1000, lowStockThreshold: 200, active: true },
  { id: 'ing-triple-sec',     name: 'Triple Sec',        baseUnit: 'ml',    currentAmount: 700,  lowStockThreshold: 100, active: true },
  { id: 'ing-gin',            name: 'Gin',               baseUnit: 'ml',    currentAmount: 140,  lowStockThreshold: 100, active: true },
  { id: 'ing-citromle',       name: 'Citromlé',          baseUnit: 'ml',    currentAmount: 500,  lowStockThreshold: 50,  active: true },
] as const

async function seedIngredients() {
  for (const ing of INGREDIENTS) {
    const { id, ...data } = ing
    await db.collection('ingredients').doc(id).set(data)
    console.log(`  ${ing.name}`)
  }
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

const PRODUCTS = [
  // Cocktails
  { id: 'prod-mojito',        name: 'Mojito',            category: 'cocktail', priceHuf: 2200, active: true },
  { id: 'prod-pina-colada',   name: 'Piña Colada',       category: 'cocktail', priceHuf: 2400, active: true },
  { id: 'prod-aperol-spritz', name: 'Aperol Spritz',     category: 'cocktail', priceHuf: 2000, active: true },
  { id: 'prod-cosmopolitan',  name: 'Cosmopolitan',      category: 'cocktail', priceHuf: 2600, active: true },
  { id: 'prod-negroni',       name: 'Negroni',           category: 'cocktail', priceHuf: 2800, active: true },
  { id: 'prod-margarita',     name: 'Margarita',         category: 'cocktail', priceHuf: 2400, active: true },
  { id: 'prod-gin-tonic',     name: 'Gin Tonic',         category: 'cocktail', priceHuf: 1800, active: true },
  // Beers
  { id: 'prod-soproni',       name: 'Soproni 0,5l',      category: 'beer',     priceHuf: 900,  active: true },
  { id: 'prod-dreher',        name: 'Dreher 0,5l',       category: 'beer',     priceHuf: 900,  active: true },
  { id: 'prod-heineken',      name: 'Heineken 0,33l',    category: 'beer',     priceHuf: 1100, active: true },
  // Wines
  { id: 'prod-furmint',       name: 'Tokaji Furmint 1dl',category: 'wine',     priceHuf: 1200, active: true },
  { id: 'prod-cabernet',      name: 'Villányi Cab. 1dl', category: 'wine',     priceHuf: 1400, active: true },
  // Spirits
  { id: 'prod-jager',         name: 'Jägermeister 4cl',  category: 'spirit',   priceHuf: 1000, active: true },
  { id: 'prod-whiskey',       name: 'Whiskey 4cl',       category: 'spirit',   priceHuf: 1200, active: true },
  { id: 'prod-rum',           name: 'Rum 4cl',           category: 'spirit',   priceHuf: 900,  active: true },
  { id: 'prod-gin',           name: 'Gin 4cl',           category: 'spirit',   priceHuf: 1000, active: true },
  // Soft
  { id: 'prod-coca-cola',     name: 'Coca-Cola 0,33l',   category: 'soft',     priceHuf: 600,  active: true },
  { id: 'prod-fanta',         name: 'Fanta 0,33l',       category: 'soft',     priceHuf: 600,  active: true },
  { id: 'prod-limonade',      name: 'Házi Limonádé',     category: 'soft',     priceHuf: 800,  active: true },
  { id: 'prod-asvanyviz',     name: 'Ásványvíz 0,5l',    category: 'soft',     priceHuf: 400,  active: true },
] as const

async function seedProducts() {
  for (const p of PRODUCTS) {
    const { id, ...data } = p
    await db.collection('products').doc(id).set(data)
    console.log(`  ${p.name}`)
  }
}

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------

const RECIPES = [
  {
    id: 'prod-mojito',
    productId: 'prod-mojito',
    ingredients: [
      { ingredientId: 'ing-feher-rum',     amount: 50  },
      { ingredientId: 'ing-lime',          amount: 1   },
      { ingredientId: 'ing-menta',         amount: 10  },
      { ingredientId: 'ing-cukorszirup',   amount: 20  },
      { ingredientId: 'ing-szensavas-viz', amount: 150 },
    ],
  },
  {
    id: 'prod-pina-colada',
    productId: 'prod-pina-colada',
    ingredients: [
      { ingredientId: 'ing-feher-rum',   amount: 50  },
      { ingredientId: 'ing-ananasle',    amount: 100 },
      { ingredientId: 'ing-kokuszkrem',  amount: 50  },
    ],
  },
  {
    id: 'prod-aperol-spritz',
    productId: 'prod-aperol-spritz',
    ingredients: [
      { ingredientId: 'ing-aperol',   amount: 90  },
      { ingredientId: 'ing-prosecco', amount: 120 },
      { ingredientId: 'ing-narancs',  amount: 1   },
    ],
  },
  {
    id: 'prod-cosmopolitan',
    productId: 'prod-cosmopolitan',
    ingredients: [
      { ingredientId: 'ing-vodka',          amount: 45 },
      { ingredientId: 'ing-triple-sec',     amount: 15 },
      { ingredientId: 'ing-vörösáfonyale',  amount: 30 },
      { ingredientId: 'ing-citromle',       amount: 15 },
    ],
  },
  {
    id: 'prod-negroni',
    productId: 'prod-negroni',
    ingredients: [
      { ingredientId: 'ing-gin',        amount: 30 },
      { ingredientId: 'ing-aperol',     amount: 30 },
      { ingredientId: 'ing-triple-sec', amount: 30 },
    ],
  },
  {
    id: 'prod-margarita',
    productId: 'prod-margarita',
    ingredients: [
      { ingredientId: 'ing-vodka',      amount: 50 },
      { ingredientId: 'ing-triple-sec', amount: 25 },
      { ingredientId: 'ing-citromle',   amount: 25 },
    ],
  },
  {
    id: 'prod-gin-tonic',
    productId: 'prod-gin-tonic',
    ingredients: [
      { ingredientId: 'ing-gin',            amount: 50  },
      { ingredientId: 'ing-szensavas-viz',  amount: 150 },
    ],
  },
  {
    id: 'prod-rum',
    productId: 'prod-rum',
    ingredients: [
      { ingredientId: 'ing-feher-rum', amount: 40 },
    ],
  },
  {
    id: 'prod-gin',
    productId: 'prod-gin',
    ingredients: [
      { ingredientId: 'ing-gin', amount: 40 },
    ],
  },
  {
    id: 'prod-limonade',
    productId: 'prod-limonade',
    ingredients: [
      { ingredientId: 'ing-citromle',      amount: 30  },
      { ingredientId: 'ing-cukorszirup',   amount: 15  },
      { ingredientId: 'ing-szensavas-viz', amount: 200 },
    ],
  },
] as const

async function seedRecipes() {
  for (const r of RECIPES) {
    const { id, ...data } = r
    await db.collection('recipes').doc(id).set(data)
    console.log(`  recipe for ${id}`)
  }
}

// ---------------------------------------------------------------------------
// Orders & items
// ---------------------------------------------------------------------------

function minsAgo(m: number): Timestamp {
  return Timestamp.fromMillis(Date.now() - m * 60 * 1000)
}

async function seedOrders(waiterUid: string, bartenderUid: string) {
  // ── Table 1: closed order, both bills paid ────────────────────────────────
  const order1Ref = db.collection('orders').doc('order-table1')
  await order1Ref.set({
    tableId: 'table-1',
    waiterId: waiterUid,
    status: 'closed',
    createdAt: minsAgo(90),
    updatedAt: minsAgo(10),
  })
  const o1items = [
    { id: 'o1-i1', productId: 'prod-mojito',        productNameSnapshot: 'Mojito',           priceHufSnapshot: 2200, quantity: 2, status: 'served', createdAt: minsAgo(88), completedAt: minsAgo(75), completedBy: bartenderUid, billId: 'bill-table1-a' },
    { id: 'o1-i2', productId: 'prod-aperol-spritz',  productNameSnapshot: 'Aperol Spritz',    priceHufSnapshot: 2000, quantity: 1, status: 'served', createdAt: minsAgo(88), completedAt: minsAgo(72), completedBy: bartenderUid, billId: 'bill-table1-a' },
    { id: 'o1-i3', productId: 'prod-soproni',        productNameSnapshot: 'Soproni 0,5l',     priceHufSnapshot: 900,  quantity: 1, status: 'served', createdAt: minsAgo(60), completedAt: minsAgo(58), completedBy: bartenderUid, billId: 'bill-table1-b' },
    { id: 'o1-i4', productId: 'prod-asvanyviz',      productNameSnapshot: 'Ásványvíz 0,5l',   priceHufSnapshot: 400,  quantity: 2, status: 'served', createdAt: minsAgo(60), completedAt: minsAgo(55), completedBy: bartenderUid, billId: 'bill-table1-b' },
  ] as const
  for (const { id, ...data } of o1items) {
    await order1Ref.collection('items').doc(id).set(data)
  }
  // Bills for table 1
  await db.collection('bills').doc('bill-table1-a').set({
    tableId: 'table-1', orderId: 'order-table1',
    itemIds: ['o1-i1', 'o1-i2'],
    totalHuf: 6400, paid: true, paidAt: minsAgo(12),
    createdAt: minsAgo(15),
  })
  await db.collection('bills').doc('bill-table1-b').set({
    tableId: 'table-1', orderId: 'order-table1',
    itemIds: ['o1-i3', 'o1-i4'],
    totalHuf: 1700, paid: true, paidAt: minsAgo(10),
    createdAt: minsAgo(15),
  })
  console.log('  order-table1 (closed, 2 bills paid)')

  // ── Table 3: active order, mix of statuses ────────────────────────────────
  const order3Ref = db.collection('orders').doc('order-table3')
  await order3Ref.set({
    tableId: 'table-3',
    waiterId: waiterUid,
    status: 'open',
    createdAt: minsAgo(40),
    updatedAt: minsAgo(3),
  })
  const o3items = [
    { id: 'o3-i1', productId: 'prod-pina-colada',   productNameSnapshot: 'Piña Colada',      priceHufSnapshot: 2400, quantity: 2, status: 'served',      createdAt: minsAgo(38), completedAt: minsAgo(30), completedBy: bartenderUid },
    { id: 'o3-i2', productId: 'prod-dreher',         productNameSnapshot: 'Dreher 0,5l',      priceHufSnapshot: 900,  quantity: 2, status: 'served',      createdAt: minsAgo(38), completedAt: minsAgo(36), completedBy: bartenderUid },
    { id: 'o3-i3', productId: 'prod-cosmopolitan',   productNameSnapshot: 'Cosmopolitan',     priceHufSnapshot: 2600, quantity: 1, status: 'ready',       createdAt: minsAgo(10), completedAt: minsAgo(5),  completedBy: bartenderUid },
    { id: 'o3-i4', productId: 'prod-gin-tonic',      productNameSnapshot: 'Gin Tonic',        priceHufSnapshot: 1800, quantity: 1, status: 'in_progress', createdAt: minsAgo(10) },
    { id: 'o3-i5', productId: 'prod-asvanyviz',      productNameSnapshot: 'Ásványvíz 0,5l',   priceHufSnapshot: 400,  quantity: 2, status: 'new',         createdAt: minsAgo(3) },
  ] as const
  for (const { id, ...data } of o3items) {
    await order3Ref.collection('items').doc(id).set(data)
  }
  console.log('  order-table3 (open: served/ready/in_progress/new)')

  // ── Table 5: busy table, newer order ─────────────────────────────────────
  const order5Ref = db.collection('orders').doc('order-table5')
  await order5Ref.set({
    tableId: 'table-5',
    waiterId: waiterUid,
    status: 'open',
    createdAt: minsAgo(20),
    updatedAt: minsAgo(1),
  })
  const o5items = [
    { id: 'o5-i1', productId: 'prod-negroni',        productNameSnapshot: 'Negroni',          priceHufSnapshot: 2800, quantity: 2, status: 'in_progress', createdAt: minsAgo(18) },
    { id: 'o5-i2', productId: 'prod-mojito',         productNameSnapshot: 'Mojito',            priceHufSnapshot: 2200, quantity: 2, status: 'in_progress', createdAt: minsAgo(18) },
    { id: 'o5-i3', productId: 'prod-heineken',       productNameSnapshot: 'Heineken 0,33l',    priceHufSnapshot: 1100, quantity: 2, status: 'ready',       createdAt: minsAgo(17), completedAt: minsAgo(8), completedBy: bartenderUid },
    { id: 'o5-i4', productId: 'prod-coca-cola',      productNameSnapshot: 'Coca-Cola 0,33l',   priceHufSnapshot: 600,  quantity: 2, status: 'new',         createdAt: minsAgo(1) },
    { id: 'o5-i5', productId: 'prod-margarita',      productNameSnapshot: 'Margarita',         priceHufSnapshot: 2400, quantity: 1, status: 'new',         createdAt: minsAgo(1) },
  ] as const
  for (const { id, ...data } of o5items) {
    await order5Ref.collection('items').doc(id).set(data)
  }
  console.log('  order-table5 (open: busy, 5 items in various states)')
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

async function seedSettings() {
  await db.collection('settings').doc('general').set({
    eurRateHuf: 400,
    updatedAt: FieldValue.serverTimestamp(),
  })
  console.log('  eurRateHuf: 400')
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('Seeding users...')
  const uids = await seedUsers()

  console.log('Seeding tables...')
  await seedTables()

  console.log('Seeding ingredients...')
  await seedIngredients()

  console.log('Seeding products...')
  await seedProducts()

  console.log('Seeding recipes...')
  await seedRecipes()

  console.log('Seeding settings...')
  await seedSettings()

  console.log('Seeding orders & bills...')
  await seedOrders(uids['waiter'], uids['bartender'])

  console.log('Done.')
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
