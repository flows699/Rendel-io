import { FieldValue } from 'firebase-admin/firestore'
import { document } from 'firebase-functions/v1/firestore'

export const onIngredientUpdate = document('ingredients/{ingredientId}')
  .onUpdate(async (change) => {
    const before = change.before.data() as
      | { currentAmount: number; lowStockThreshold: number }
      | undefined
    const after = change.after.data() as
      | { currentAmount: number; lowStockThreshold: number; lowStockFlag?: boolean }
      | undefined

    if (!before || !after) return null

    const wasLow = before.currentAmount < before.lowStockThreshold
    const isNowLow = after.currentAmount < after.lowStockThreshold

    if (wasLow === isNowLow) return null

    return change.after.ref.update({
      lowStockFlag: isNowLow,
      lowStockFlagUpdatedAt: FieldValue.serverTimestamp(),
    })
  })
