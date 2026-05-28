import { FieldValue } from 'firebase-admin/firestore'
import { onDocumentUpdated } from 'firebase-functions/v2/firestore'

export const onIngredientUpdate = onDocumentUpdated(
  'ingredients/{ingredientId}',
  async (event) => {
    const before = event.data?.before.data() as
      | { currentAmount: number; lowStockThreshold: number }
      | undefined
    const after = event.data?.after.data() as
      | { currentAmount: number; lowStockThreshold: number; lowStockFlag?: boolean }
      | undefined

    if (!before || !after) return null

    const wasLow = before.currentAmount < before.lowStockThreshold
    const isNowLow = after.currentAmount < after.lowStockThreshold

    // No transition — nothing to do
    if (wasLow === isNowLow) return null

    return event.data?.after.ref.update({
      lowStockFlag: isNowLow,
      lowStockFlagUpdatedAt: FieldValue.serverTimestamp(),
    })
  },
)
