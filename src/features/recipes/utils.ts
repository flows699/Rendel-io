import type { RecipeIngredient } from '@shared/types/firestore'

export type IngredientUsage = {
  ingredientId: string
  needed: number
}

/** Calculate the amount of each ingredient needed for `quantity` items. */
export function calcIngredientUsage(
  recipeIngredients: RecipeIngredient[],
  quantity: number,
): IngredientUsage[] {
  return recipeIngredients.map((ri) => ({
    ingredientId: ri.ingredientId,
    needed: ri.amount * quantity,
  }))
}

/** Check which ingredients have insufficient stock. Returns their ids. */
export function findInsufficientIngredients(
  usage: IngredientUsage[],
  stock: Record<string, number>,
): string[] {
  return usage
    .filter((u) => (stock[u.ingredientId] ?? 0) < u.needed)
    .map((u) => u.ingredientId)
}
