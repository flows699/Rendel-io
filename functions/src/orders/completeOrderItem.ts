import * as admin from 'firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import * as logger from 'firebase-functions/logger'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'
import { parseDoc } from '../parse'
import { IngredientSchema, OrderItemSchema, RecipeSchema } from '../shared'

const Input = z.object({
  orderId: z.string().min(1),
  itemId: z.string().min(1),
})

export const completeOrderItem = onCall(async (request) => {
  const caller = requireRole(request, ['bartender', 'admin'])

  const parsed = Input.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { orderId, itemId } = parsed.data
  const completedBy = caller.uid

  const firestore = admin.firestore()

  try {
    await firestore.runTransaction(async (tx) => {
      const itemRef = firestore.doc(`orders/${orderId}/items/${itemId}`)
      const itemSnap = await tx.get(itemRef)

      if (!itemSnap.exists) {
        throw new HttpsError('not-found', 'A tétel nem található')
      }

      // Defence in depth against a forged quantity, checked on the raw field
      // and before the parse below. firestore.rules already pins a 'new'
      // item's quantity to a positive int and OrderItemSchema repeats it —
      // but this function is what multiplies it by the recipe amount, so the
      // check that matters most is stated where the damage would happen, and
      // names the actual problem instead of reporting a malformed document.
      const rawQuantity = itemSnap.get('quantity') as unknown
      if (typeof rawQuantity !== 'number' || !Number.isInteger(rawQuantity) || rawQuantity <= 0) {
        throw new HttpsError('failed-precondition', 'A tétel mennyisége érvénytelen')
      }

      const item = parseDoc(OrderItemSchema, itemSnap, 'a rendelési tétel')

      if (item.status !== 'new' && item.status !== 'in_progress') {
        throw new HttpsError(
          'failed-precondition',
          `A tétel már ${item.status} állapotban van`,
        )
      }

      const recipeRef = firestore.doc(`recipes/${item.productId}`)
      const recipeSnap = await tx.get(recipeRef)

      if (!recipeSnap.exists) {
        // A product without a recipe is not stock-tracked (bottled beer, soft
        // drinks): completing it is legitimate and deducts nothing. Logged
        // rather than silent, so a genuinely missing recipe is findable
        // instead of quietly draining nothing. See DECISIONS.md (2026-09-21).
        logger.info('completeOrderItem: product has no recipe, no stock deducted', {
          productId: item.productId,
          orderId,
          itemId,
        })
      } else {
        const recipe = parseDoc(RecipeSchema, recipeSnap, 'a receptúra')

        const ingredientRefs = recipe.ingredients.map((ri) =>
          firestore.doc(`ingredients/${ri.ingredientId}`),
        )
        const ingredientSnaps = await Promise.all(
          ingredientRefs.map((ref) => tx.get(ref)),
        )

        const insufficient: string[] = []
        const deductions = ingredientSnaps.map((snap, idx) => {
          const recipeIngredient = recipe.ingredients[idx]!
          if (!snap.exists) {
            // Used to be skipped silently — the quietest way for the stock
            // model to drift, since the drink is served either way.
            throw new HttpsError(
              'failed-precondition',
              'A recept ismeretlen alapanyagra hivatkozik',
              { ingredientId: recipeIngredient.ingredientId },
            )
          }
          const ingredient = parseDoc(IngredientSchema, snap, 'egy alapanyag')
          const needed = recipeIngredient.amount * item.quantity
          if (ingredient.currentAmount < needed) {
            insufficient.push(ingredient.name)
          }
          return { ref: ingredientRefs[idx]!, needed }
        })

        if (insufficient.length > 0) {
          throw new HttpsError('failed-precondition', 'INSUFFICIENT_STOCK', {
            ingredientNames: insufficient,
          })
        }

        for (const { ref, needed } of deductions) {
          tx.update(ref, { currentAmount: FieldValue.increment(-needed) })
        }
      }

      tx.update(itemRef, {
        status: 'ready',
        completedAt: FieldValue.serverTimestamp(),
        completedBy,
      })
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logger.error('completeOrderItem: unexpected failure', { orderId, itemId, err })
    throw new HttpsError('internal', 'Ismeretlen hiba történt')
  }

  return { success: true }
})
