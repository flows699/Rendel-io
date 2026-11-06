import { z } from 'zod'

// Duck-typed Timestamp — accepts both firebase/firestore and firebase-admin Timestamps.
// Includes toDate() so callers can format timestamps without casting.
type TimestampLike = { seconds: number; nanoseconds: number; toDate(): Date }
const TimestampSchema = z.custom<TimestampLike>(
  (val) =>
    val !== null &&
    typeof val === 'object' &&
    'seconds' in (val as object) &&
    'nanoseconds' in (val as object),
)

export const UserSchema = z.object({
  id: z.string(),
  uid: z.string(),
  email: z.string(),
  displayName: z.string(),
  role: z.enum(['admin', 'bartender', 'waiter']),
  active: z.boolean(),
  createdAt: TimestampSchema.nullable(),
})
export type User = z.infer<typeof UserSchema>

export const TableStatusSchema = z.enum(['free', 'occupied', 'reserved'])
export type TableStatus = z.infer<typeof TableStatusSchema>

export const TableShapeSchema = z.enum(['rect', 'circle'])
export type TableShape = z.infer<typeof TableShapeSchema>

// reservation.time is a user-chosen domain timestamp (Timestamp.fromDate), not an audit field
export const ReservationSchema = z.object({
  guestName: z.string().min(1),
  time: TimestampSchema,
  phone: z.string().optional(),
})
export type Reservation = z.infer<typeof ReservationSchema>

export const TableSchema = z.object({
  id: z.string(),
  number: z.number().int().positive(),
  capacity: z.number().int().positive(),
  status: TableStatusSchema,
  // floor plan geometry — px in logical 1000×700 canvas
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  shape: TableShapeSchema.optional(),
  reservation: ReservationSchema.nullable().optional(),
})
export type Table = z.infer<typeof TableSchema>

export const ProductCategorySchema = z.enum([
  'cocktail',
  'beer',
  'wine',
  'spirit',
  'soft',
  'coffee',
  'other',
])
export type ProductCategory = z.infer<typeof ProductCategorySchema>

export const ProductSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: ProductCategorySchema,
  priceHuf: z.number().int().positive(),
  active: z.boolean(),
  imageUrl: z.string().optional(),
})
export type Product = z.infer<typeof ProductSchema>

export const IngredientSchema = z.object({
  id: z.string(),
  name: z.string(),
  baseUnit: z.enum(['ml', 'g', 'piece']),
  // Integer, always in baseUnit. The ledger invariant sum(delta) == currentAmount
  // would only hold approximately over floats, which is worthless as an audit.
  currentAmount: z.number().int().nonnegative(),
  lowStockThreshold: z.number().int().nonnegative(),
  active: z.boolean(),
})
export type Ingredient = z.infer<typeof IngredientSchema>

export const StockMovementReasonSchema = z.enum([
  'sale',
  'refill',
  'correction',
  'waste',
  'reversal',
])
export type StockMovementReason = z.infer<typeof StockMovementReasonSchema>

// /stockMovements — append-only ledger. Every write to Ingredient.currentAmount
// happens in a transaction that also appends one of these rows, so the stock
// level is reconstructible: sum(delta) == currentAmount for every ingredient.
export const StockMovementSchema = z.object({
  id: z.string(),
  ingredientId: z.string().min(1),
  /** Signed, in the ingredient's baseUnit. Negative = left the stock. Never 0. */
  delta: z.number().int(),
  /** currentAmount after this movement — the ledger self-checks without a join. */
  balanceAfter: z.number().int().nonnegative(),
  reason: StockMovementReasonSchema,
  // Both or neither: an item lives at orders/{orderId}/items/{itemId}, so an
  // itemId on its own is an unresolvable reference.
  orderId: z.string().optional(),
  orderItemId: z.string().optional(),
  userId: z.string(),
  /** The admin's reason in words, for 'correction' and 'waste'. */
  note: z.string().max(200).optional(),
  createdAt: TimestampSchema.nullable(),
})
export type StockMovement = z.infer<typeof StockMovementSchema>

export const RecipeIngredientSchema = z.object({
  ingredientId: z.string(),
  amount: z.number().int().positive(),
})
export type RecipeIngredient = z.infer<typeof RecipeIngredientSchema>

export const RecipeSchema = z.object({
  id: z.string(),
  productId: z.string(),
  // On the field, not the object: makeConverter calls .omit(), which Zod 4
  // refuses on an object carrying refinements. A repeated ingredient makes
  // completeOrderItem deduct once but write two ledger rows.
  ingredients: z.array(RecipeIngredientSchema).refine(
    (rows) => new Set(rows.map((r) => r.ingredientId)).size === rows.length,
    { message: 'Egy alapanyag csak egyszer szerepelhet a receptúrában' },
  ),
})
export type Recipe = z.infer<typeof RecipeSchema>

export const OrderStatusSchema = z.enum(['open', 'closed', 'cancelled'])
export type OrderStatus = z.infer<typeof OrderStatusSchema>

export const OrderSchema = z.object({
  id: z.string(),
  tableId: z.string(),
  waiterId: z.string(),
  status: OrderStatusSchema,
  createdAt: TimestampSchema.nullable(),
  updatedAt: TimestampSchema.nullable(),
  // No denormalized total: the OrderItem docs are the source of truth and every
  // view sums them live. See DECISIONS.md (2026-09-20).
})
export type Order = z.infer<typeof OrderSchema>

export const OrderItemStatusSchema = z.enum([
  'new',
  'in_progress',
  'ready',
  'served',
  'cancelled',
])
export type OrderItemStatus = z.infer<typeof OrderItemStatusSchema>

export const OrderItemSchema = z.object({
  id: z.string(),
  productId: z.string(),
  productNameSnapshot: z.string(),
  priceHufSnapshot: z.number().int().positive(),
  quantity: z.number().int().positive(),
  status: OrderItemStatusSchema,
  createdAt: TimestampSchema.nullable(),
  completedAt: TimestampSchema.nullable().optional(),
  completedBy: z.string().optional(),
  billId: z.string().optional(),
})
export type OrderItem = z.infer<typeof OrderItemSchema>

// Currency the guest actually settled in. HUF stays the canonical currency of
// the system (totalHuf / tipHuf); EUR is a payment attribute, never a price.
export const PaymentCurrencySchema = z.enum(['HUF', 'EUR'])
export type PaymentCurrency = z.infer<typeof PaymentCurrencySchema>

export const BillSchema = z.object({
  id: z.string(),
  tableId: z.string(),
  orderId: z.string(),
  itemIds: z.array(z.string()),
  totalHuf: z.number().int().nonnegative(),
  // Optional guest tip, kept separate from totalHuf so revenue and tips never mix.
  // Paid total = totalHuf + (tipHuf ?? 0).
  tipHuf: z.number().int().nonnegative().optional(),
  paid: z.boolean(),
  paidAt: TimestampSchema.nullable().optional(),
  createdAt: TimestampSchema.nullable(),
  // ── Payment record, written by markBillPaid. All optional: bills settled
  // before multi-currency existed are plain HUF and must still parse.
  paymentCurrency: PaymentCurrencySchema.optional(),
  // Amount actually handed over, in the minor unit of paymentCurrency:
  // forint for HUF, cent for EUR — so money stays integer everywhere.
  paidAmountMinor: z.number().int().nonnegative().optional(),
  // Rate snapshot at payment time, same principle as priceHufSnapshot:
  // a later rate change must never rewrite what a closed bill was worth.
  eurRateHuf: z.number().int().positive().nullable().optional(),
})
export type Bill = z.infer<typeof BillSchema>

// /settings/general — venue-wide operational settings the admin edits.
export const SettingsSchema = z.object({
  id: z.string(),
  /** 1 EUR = N Ft, integer (no sub-forint precision exists in cash handling). */
  eurRateHuf: z.number().int().positive(),
  updatedAt: TimestampSchema.nullable(),
})
export type Settings = z.infer<typeof SettingsSchema>

/** Document id of the single settings doc. */
export const SETTINGS_DOC_ID = 'general'
