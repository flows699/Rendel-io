import * as admin from 'firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import * as logger from 'firebase-functions/logger'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { requireRole } from '../auth'
import { parseDoc } from '../parse'
import {
  ADMIN_ADJUST_REASONS,
  IngredientSchema,
  checkAdjustment,
  isReasonConsistent,
} from '../shared'

const AdjustStockInput = z.object({
  ingredientId: z.string().min(1),
  /** Signed: positive tops the stock up, negative takes from it. */
  delta: z.number().int(),
  reason: z.enum(ADMIN_ADJUST_REASONS),
  note: z.string().max(200).optional(),
})

const PROBLEM_MESSAGES: Record<string, string> = {
  zero: 'A mennyiség nem lehet nulla',
  'not-integer': 'A mennyiség csak egész szám lehet',
  'too-large': 'A mennyiség túl nagy',
  insufficient: 'Nincs ennyi készleten',
  'above-ceiling': 'A készlet így túllépné a felső határt',
}

/**
 * The only way stock is written by hand.
 *
 * It replaces a client-side `updateDoc(..., { currentAmount: increment(n) })`,
 * which had no transaction, no server-side validation and — the reason it had
 * to move — left no trace of who topped up what, or why. Now the balance and
 * its ledger row are written together or not at all, which is what lets
 * firestore.rules deny the client every write that touches `currentAmount`.
 *
 * Admin only. Whoever can add stock can also make their own shortfall
 * disappear, so this is not a bartender's button.
 */
export const adjustStock = onCall(async (request) => {
  const caller = requireRole(request, ['admin'])

  const parsed = AdjustStockInput.safeParse(request.data)
  if (!parsed.success) {
    logger.warn('adjustStock: invalid input', { issues: parsed.error.issues })
    throw new HttpsError('invalid-argument', 'Érvénytelen adat')
  }
  const { ingredientId, delta, reason, note } = parsed.data

  if (!isReasonConsistent(reason, delta)) {
    throw new HttpsError('invalid-argument', 'Az indok nem illik a mennyiséghez')
  }

  const firestore = admin.firestore()

  try {
    return await firestore.runTransaction(async (tx) => {
      const ref = firestore.doc(`ingredients/${ingredientId}`)
      const snap = await tx.get(ref)
      if (!snap.exists) {
        throw new HttpsError('not-found', 'Az alapanyag nem található')
      }

      const ingredient = parseDoc(IngredientSchema, snap, 'egy alapanyag')
      if (!ingredient.active) {
        // The ingredient list filters on active, so a movement here would
        // accumulate in a ledger nobody can open.
        throw new HttpsError('failed-precondition', 'Az alapanyag törölve van')
      }

      const check = checkAdjustment(ingredient.currentAmount, delta)
      if (!check.ok) {
        // Deliberately not the INSUFFICIENT_STOCK code: that string is the
        // contract of the bar's Kanban toast, and it names recipe ingredients.
        throw new HttpsError(
          'failed-precondition',
          PROBLEM_MESSAGES[check.problem] ?? 'Érvénytelen mennyiség',
        )
      }

      tx.update(ref, { currentAmount: check.balanceAfter })
      tx.create(firestore.collection('stockMovements').doc(), {
        ingredientId,
        delta,
        balanceAfter: check.balanceAfter,
        reason,
        userId: caller.uid,
        // Spread-guarded: Firestore rejects an explicit undefined.
        ...(note ? { note } : {}),
        createdAt: FieldValue.serverTimestamp(),
      })

      return { balanceAfter: check.balanceAfter }
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logger.error('adjustStock: unexpected failure', { ingredientId, delta, reason, err })
    throw new HttpsError('internal', 'Ismeretlen hiba történt')
  }
})
