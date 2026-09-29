import { describe, expect, it } from 'vitest'
import {
  MAX_STOCK_ADJUSTMENT,
  MAX_STOCK_LEVEL,
  checkAdjustment,
  isReasonConsistent,
} from '@shared/lib/stock'

describe('checkAdjustment', () => {
  it('accepts a refill and returns the resulting balance', () => {
    expect(checkAdjustment(2000, 500)).toEqual({ ok: true, balanceAfter: 2500 })
  })

  it('accepts a deduction that stays within stock', () => {
    expect(checkAdjustment(2000, -500)).toEqual({ ok: true, balanceAfter: 1500 })
  })

  it('accepts emptying the stock to exactly zero', () => {
    expect(checkAdjustment(2000, -2000)).toEqual({ ok: true, balanceAfter: 0 })
  })

  it('rejects a deduction larger than the stock', () => {
    expect(checkAdjustment(2000, -2001)).toEqual({ ok: false, problem: 'insufficient' })
  })

  it('rejects a zero delta — a movement that moved nothing is not a movement', () => {
    expect(checkAdjustment(2000, 0)).toEqual({ ok: false, problem: 'zero' })
  })

  it('rejects a fractional delta', () => {
    expect(checkAdjustment(2000, 0.5)).toEqual({ ok: false, problem: 'not-integer' })
    expect(checkAdjustment(2000, -12.3)).toEqual({ ok: false, problem: 'not-integer' })
  })

  it('rejects a delta above the single-adjustment limit', () => {
    expect(checkAdjustment(0, MAX_STOCK_ADJUSTMENT + 1)).toEqual({
      ok: false,
      problem: 'too-large',
    })
    // The limit itself is allowed.
    expect(checkAdjustment(0, MAX_STOCK_ADJUSTMENT)).toEqual({
      ok: true,
      balanceAfter: MAX_STOCK_ADJUSTMENT,
    })
  })

  it('rejects a result above the stock ceiling even when the delta is legal', () => {
    expect(checkAdjustment(MAX_STOCK_LEVEL, 1)).toEqual({ ok: false, problem: 'above-ceiling' })
  })

  it('rejects NaN as a non-integer rather than letting it through as a comparison', () => {
    // The bug this guards: NaN < 0 is false, so a naive check would accept it
    // and write currentAmount: NaN.
    expect(checkAdjustment(2000, NaN)).toEqual({ ok: false, problem: 'not-integer' })
  })
})

describe('isReasonConsistent', () => {
  it('a refill only adds', () => {
    expect(isReasonConsistent('refill', 500)).toBe(true)
    expect(isReasonConsistent('refill', -500)).toBe(false)
  })

  it('waste only removes', () => {
    expect(isReasonConsistent('waste', -40)).toBe(true)
    expect(isReasonConsistent('waste', 40)).toBe(false)
  })

  it('a correction goes both ways', () => {
    expect(isReasonConsistent('correction', 40)).toBe(true)
    expect(isReasonConsistent('correction', -40)).toBe(true)
  })

  it('no reason is consistent with a zero delta', () => {
    expect(isReasonConsistent('refill', 0)).toBe(false)
    expect(isReasonConsistent('waste', 0)).toBe(false)
    expect(isReasonConsistent('correction', 0)).toBe(false)
  })

  it('leaves the function-written reasons to their functions', () => {
    // completeOrderItem derives the sign from the recipe, reverseOrderItem from
    // the row it negates — neither needs a second opinion here.
    expect(isReasonConsistent('sale', -80)).toBe(true)
    expect(isReasonConsistent('reversal', 80)).toBe(true)
  })
})
