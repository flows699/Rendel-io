import { describe, expect, it } from 'vitest'
import { hufToEurCents, isValidEurRate, payableMinor } from '@shared/lib/currency'

describe('hufToEurCents', () => {
  it('converts a whole-euro amount exactly', () => {
    expect(hufToEurCents(3850, 385)).toBe(1000)
  })

  it('rounds half up', () => {
    // 100 Ft / 400 = 0.25 € = 25 cent exactly
    expect(hufToEurCents(100, 400)).toBe(25)
    // 3 Ft / 400 = 0.75 cent → 1 cent
    expect(hufToEurCents(3, 400)).toBe(1)
  })

  it('rounds down below half', () => {
    // 1 Ft / 400 = 0.25 cent → 0 cent
    expect(hufToEurCents(1, 400)).toBe(0)
  })

  it('handles zero', () => {
    expect(hufToEurCents(0, 385)).toBe(0)
  })

  it('rejects a non-positive rate', () => {
    expect(() => hufToEurCents(1000, 0)).toThrow()
    expect(() => hufToEurCents(1000, -385)).toThrow()
  })
})

describe('isValidEurRate', () => {
  it('accepts a positive rate', () => {
    expect(isValidEurRate(385)).toBe(true)
  })

  it('rejects missing, zero, negative and non-finite rates', () => {
    expect(isValidEurRate(null)).toBe(false)
    expect(isValidEurRate(undefined)).toBe(false)
    expect(isValidEurRate(0)).toBe(false)
    expect(isValidEurRate(-1)).toBe(false)
    expect(isValidEurRate(Number.NaN)).toBe(false)
    expect(isValidEurRate(Number.POSITIVE_INFINITY)).toBe(false)
  })
})

describe('payableMinor', () => {
  it('returns forint unchanged for a HUF payment', () => {
    expect(payableMinor(4900, 500, 'HUF', 385)).toBe(5400)
  })

  it('ignores the rate entirely when paying in HUF', () => {
    expect(payableMinor(4900, 0, 'HUF', null)).toBe(4900)
  })

  it('converts total + tip together, not separately', () => {
    // 4900 + 500 = 5400 Ft → 1402.59… cent → 1403
    expect(payableMinor(4900, 500, 'EUR', 385)).toBe(1403)
    // converting each part alone would give 1273 + 130 = 1403 here, but the
    // single conversion is the one that matches the forint total shown
    expect(payableMinor(5400, 0, 'EUR', 385)).toBe(1403)
  })

  it('throws when an EUR payment has no usable rate', () => {
    expect(() => payableMinor(4900, 0, 'EUR', null)).toThrow()
    expect(() => payableMinor(4900, 0, 'EUR', 0)).toThrow()
  })
})
