import {
  FieldValue,
  type DocumentData,
  type FirestoreDataConverter,
  type PartialWithFieldValue,
  type QueryDocumentSnapshot,
  type SetOptions,
  type WithFieldValue,
} from 'firebase/firestore'
import { z } from 'zod'
import {
  BillSchema,
  IngredientSchema,
  OrderItemSchema,
  OrderSchema,
  ProductSchema,
  RecipeSchema,
  SettingsSchema,
  StockMovementSchema,
  TableSchema,
  UserSchema,
  type Bill,
  type Ingredient,
  type Order,
  type OrderItem,
  type Product,
  type Recipe,
  type Settings,
  type StockMovement,
  type Table,
  type User,
} from '@shared/types/firestore'

/**
 * A serverTimestamp() sentinel is a FieldValue with no `seconds`/`nanoseconds`,
 * so it can never satisfy TimestampSchema (shared/types/firestore.ts) — which is
 * duck-typed precisely because shared/ must not import either Firebase SDK.
 * Swapping each sentinel for a Timestamp-shaped stub lets the write-side parse
 * see a well-formed document. The stub exists only in the parse input; what goes
 * to Firestore is the untouched original (see toFirestore below).
 */
const TIMESTAMP_STUB = { seconds: 0, nanoseconds: 0, toDate: () => new Date(0) }

/**
 * Top level only, deliberately. Every sentinel this app writes is an audit field
 * on the document root (`createdAt`, `updatedAt`); the one nested timestamp,
 * `reservation.time`, is a real Timestamp.fromDate rather than a sentinel. A
 * recursive walk would cost a deep clone on every write to catch a case that
 * does not exist — if one ever does, its schema field will reject it here and
 * say so, which is the failure mode we want.
 */
function stubSentinels(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key in data) {
    const value = data[key]
    out[key] = value instanceof FieldValue ? TIMESTAMP_STUB : value
  }
  return out
}

/**
 * The write schema is only ever applied to what Firestore actually hands the
 * converter, which is narrower than it looks: the SDK runs toFirestore for
 * setDoc / addDoc / WriteBatch.set / Transaction.set and **not** for updateDoc or
 * Transaction.update. The ~20 partial updates in features/*\/api.ts therefore
 * never reach this file, and are validated by value in firestore.rules instead —
 * see docs/DECISIONS.md.
 */
// `parse` is replaced rather than intersected: ZodObject's own signature wins in
// an intersection and would widen the read result back to Record<string, unknown>.
type DocSchema<T> = Omit<z.ZodObject<z.ZodRawShape>, 'parse'> & {
  parse: (data: unknown) => T
}

function makeConverter<T extends { id: string }>(
  schema: DocSchema<T>,
  /** Collection name, so a thrown error names the converter that rejected. */
  what: string,
): FirestoreDataConverter<T> {
  // Built once per converter, not per write.
  const writeSchema = schema.omit({ id: true })
  const mergeSchema = writeSchema.partial()

  return {
    toFirestore(
      data: WithFieldValue<T> | PartialWithFieldValue<T>,
      options?: SetOptions,
    ): DocumentData {
      const { id: _id, ...rest } = data as Record<string, unknown>

      // A merge write is partial by definition, so required fields may be absent.
      const isMerge =
        options !== undefined &&
        (('merge' in options && options.merge === true) || 'mergeFields' in options)
      const result = (isMerge ? mergeSchema : writeSchema).safeParse(stubSentinels(rest))
      if (!result.success) {
        // Throws rather than warns: a write that does not match its own schema is
        // a bug, and the caller's catch turns it into a generic Hungarian toast,
        // so no Zod text reaches the UI. The detail below goes to the console.
        throw new Error(`${what}: invalid document write\n${z.prettifyError(result.error)}`)
      }

      // `rest`, not `result.data` — the parse is a check, never a transform.
      // Two reasons, both load-bearing: the real serverTimestamp() sentinel has
      // to reach Firestore (the stub above must not), and z.object() strips
      // unknown keys, so returning the parsed copy would silently drop data in
      // the very step meant to protect it.
      return rest
    },
    fromFirestore(snap: QueryDocumentSnapshot): T {
      return schema.parse({ id: snap.id, ...snap.data() })
    },
  }
}

export const userConverter = makeConverter<User>(UserSchema, 'users')
export const tableConverter = makeConverter<Table>(TableSchema, 'tables')
export const productConverter = makeConverter<Product>(ProductSchema, 'products')
export const ingredientConverter = makeConverter<Ingredient>(IngredientSchema, 'ingredients')
export const recipeConverter = makeConverter<Recipe>(RecipeSchema, 'recipes')
export const orderConverter = makeConverter<Order>(OrderSchema, 'orders')
export const orderItemConverter = makeConverter<OrderItem>(OrderItemSchema, 'orders/items')
export const billConverter = makeConverter<Bill>(BillSchema, 'bills')
export const settingsConverter = makeConverter<Settings>(SettingsSchema, 'settings')
// Read-only on the client: the ledger is append-only and written by Cloud
// Functions alone, which firestore.rules enforces.
export const stockMovementConverter = makeConverter<StockMovement>(
  StockMovementSchema,
  'stockMovements',
)
