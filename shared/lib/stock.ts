import type { StockMovementReason } from '../types/firestore'

/**
 * Stock is an integer count of the ingredient's baseUnit (ml, g or piece) —
 * the smallest unit the venue actually measures in. The ledger's invariant,
 * sum(delta) == currentAmount, is only exact over integers.
 *
 * These helpers guard the *manual* write path (adjustStock). The sale path in
 * completeOrderItem keeps its own sufficiency check, because that one has to
 * collect ingredient names for the INSUFFICIENT_STOCK toast.
 */

/** Largest single manual adjustment. A mistyped 500000000 must not be storable. */
export const MAX_STOCK_ADJUSTMENT = 1_000_000

/** Ceiling for the resulting balance, for the same reason. */
export const MAX_STOCK_LEVEL = 10_000_000

/**
 * Reasons an admin may write by hand. 'sale' and 'reversal' are missing on
 * purpose: only completeOrderItem and reverseOrderItem may write those.
 * This is the single source for both the callable's Zod input and the
 * frontend's Select options.
 */
export const ADMIN_ADJUST_REASONS = ['refill', 'correction', 'waste'] as const
export type AdminAdjustReason = (typeof ADMIN_ADJUST_REASONS)[number]

export type AdjustmentProblem =
  | 'zero'
  | 'not-integer'
  | 'too-large'
  | 'insufficient'
  | 'above-ceiling'

export type AdjustmentCheck =
  | { ok: true; balanceAfter: number }
  | { ok: false; problem: AdjustmentProblem }

/**
 * Validates a signed adjustment against the current balance and returns the
 * resulting balance, so the caller writes a value it has already checked
 * rather than an increment whose result it never sees.
 */
export function checkAdjustment(currentAmount: number, delta: number): AdjustmentCheck {
  if (!Number.isInteger(delta)) return { ok: false, problem: 'not-integer' }
  if (delta === 0) return { ok: false, problem: 'zero' }
  if (Math.abs(delta) > MAX_STOCK_ADJUSTMENT) return { ok: false, problem: 'too-large' }

  const balanceAfter = currentAmount + delta
  if (balanceAfter < 0) return { ok: false, problem: 'insufficient' }
  if (balanceAfter > MAX_STOCK_LEVEL) return { ok: false, problem: 'above-ceiling' }

  return { ok: true, balanceAfter }
}

/**
 * A refill only ever adds and waste only ever removes; a correction goes both
 * ways. Without this, `{ reason: 'refill', delta: -500 }` would be a legal
 * ledger row that reads as a lie.
 */
export function isReasonConsistent(reason: StockMovementReason, delta: number): boolean {
  if (reason === 'refill') return delta > 0
  if (reason === 'waste') return delta < 0
  if (reason === 'correction') return delta !== 0
  // 'sale' and 'reversal' are written by the order functions, which derive the
  // sign from the recipe and from the row being reversed.
  return true
}
