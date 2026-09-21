import * as admin from 'firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'

const Input = z.object({
  orderId: z.string().min(1),
  itemId: z.string().min(1),
})

export const completeOrderItem = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Bejelentkezés szükséges')
  }
  const callerRole = request.auth.token['role']
  if (callerRole !== 'bartender' && callerRole !== 'admin') {
    throw new HttpsError('permission-denied', 'Csak bárpultos vagy admin hívhatja meg')
  }

  const parsed = Input.safeParse(request.data)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.message)
  }
  const { orderId, itemId } = parsed.data
  const completedBy = request.auth.uid

  const firestore = admin.firestore()

  try {
    await firestore.runTransaction(async (tx) => {
      const itemRef = firestore.doc(`orders/${orderId}/items/${itemId}`)
      const itemSnap = await tx.get(itemRef)

      if (!itemSnap.exists) {
        throw new HttpsError('not-found', 'A tétel nem található')
      }

      const item = itemSnap.data() as {
        status: string
        productId: string
        quantity: number
      }

      if (item.status !== 'new' && item.status !== 'in_progress') {
        throw new HttpsError(
          'failed-precondition',
          `A tétel már ${item.status} állapotban van`,
        )
      }

      // Defence in depth against a forged quantity. firestore.rules already
      // pins a 'new' item's quantity to a positive int, but this function is
      // what multiplies it by the recipe amount: a negative value would flip
      // every deduction below into an increment, minting stock out of nothing.
      // The rule and this check must both fail for that to happen.
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new HttpsError(
          'failed-precondition',
          'A tétel mennyisége érvénytelen',
        )
      }

      const recipeRef = firestore.doc(`recipes/${item.productId}`)
      const recipeSnap = await tx.get(recipeRef)

      if (recipeSnap.exists) {
        const recipe = recipeSnap.data() as {
          ingredients: Array<{ ingredientId: string; amount: number }>
        }

        const ingredientRefs = recipe.ingredients.map((ri) =>
          firestore.doc(`ingredients/${ri.ingredientId}`),
        )
        const ingredientSnaps = await Promise.all(
          ingredientRefs.map((ref) => tx.get(ref)),
        )

        const insufficient: string[] = []
        ingredientSnaps.forEach((snap, idx) => {
          if (!snap.exists) return
          const ingredient = snap.data() as {
            name: string
            currentAmount: number
          }
          const needed = recipe.ingredients[idx]!.amount * item.quantity
          if (ingredient.currentAmount < needed) {
            insufficient.push(ingredient.name)
          }
        })

        if (insufficient.length > 0) {
          throw new HttpsError('failed-precondition', 'INSUFFICIENT_STOCK', {
            ingredientNames: insufficient,
          })
        }

        ingredientSnaps.forEach((snap, idx) => {
          if (!snap.exists) return
          const needed = recipe.ingredients[idx]!.amount * item.quantity
          tx.update(ingredientRefs[idx]!, {
            currentAmount: FieldValue.increment(-needed),
          })
        })
      }

      tx.update(itemRef, {
        status: 'ready',
        completedAt: FieldValue.serverTimestamp(),
        completedBy,
      })
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    throw new HttpsError('internal', 'Ismeretlen hiba történt')
  }

  return { success: true }
})
