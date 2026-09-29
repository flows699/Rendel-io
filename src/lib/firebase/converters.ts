import {
  type DocumentData,
  type FirestoreDataConverter,
  type PartialWithFieldValue,
  type QueryDocumentSnapshot,
  type SetOptions,
  type WithFieldValue,
} from 'firebase/firestore'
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

function makeConverter<T extends { id: string }>(
  schema: { parse: (data: unknown) => T },
): FirestoreDataConverter<T> {
  return {
    toFirestore(
      data: WithFieldValue<T> | PartialWithFieldValue<T>,
      _options?: SetOptions,
    ): DocumentData {
      const { id: _id, ...rest } = data as Record<string, unknown>
      return rest
    },
    fromFirestore(snap: QueryDocumentSnapshot): T {
      return schema.parse({ id: snap.id, ...snap.data() })
    },
  }
}

export const userConverter = makeConverter<User>(UserSchema)
export const tableConverter = makeConverter<Table>(TableSchema)
export const productConverter = makeConverter<Product>(ProductSchema)
export const ingredientConverter = makeConverter<Ingredient>(IngredientSchema)
export const recipeConverter = makeConverter<Recipe>(RecipeSchema)
export const orderConverter = makeConverter<Order>(OrderSchema)
export const orderItemConverter = makeConverter<OrderItem>(OrderItemSchema)
export const billConverter = makeConverter<Bill>(BillSchema)
export const settingsConverter = makeConverter<Settings>(SettingsSchema)
// Read-only on the client: the ledger is append-only and written by Cloud
// Functions alone, which firestore.rules enforces.
export const stockMovementConverter = makeConverter<StockMovement>(StockMovementSchema)
