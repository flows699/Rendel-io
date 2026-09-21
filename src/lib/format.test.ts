import { describe, expect, it } from 'vitest'
import { formatHuf, formatMinutes } from './format'

describe('formatHuf', () => {
  it('formats zero', () => expect(formatHuf(0)).toBe('0 Ft'))
  it('contains the digits and Ft suffix for 1000', () => {
    const result = formatHuf(1000)
    expect(result.replace(/\D/g, '')).toBe('1000')
    expect(result).toMatch(/Ft$/)
  })
  it('contains all digits for a large amount', () => {
    const result = formatHuf(12345)
    expect(result.replace(/\D/g, '')).toBe('12345')
    expect(result).toContain('Ft')
  })
  it('contains digits for a typical drink price', () => {
    const result = formatHuf(1500)
    expect(result.replace(/\D/g, '')).toBe('1500')
    expect(result).toContain('Ft')
  })
  it('always ends with Ft', () => {
    expect(formatHuf(0)).toMatch(/Ft$/)
    expect(formatHuf(999)).toMatch(/Ft$/)
    expect(formatHuf(1000000)).toMatch(/Ft$/)
  })
  it('negative amounts include the digits and Ft', () => {
    const result = formatHuf(-500)
    expect(result.replace(/[^0-9]/g, '')).toBe('500')
    expect(result).toContain('Ft')
  })
  it('produces a string', () => expect(typeof formatHuf(100)).toBe('string'))
})

describe('formatMinutes', () => {
  it('shows plain minutes under an hour', () => {
    expect(formatMinutes(0)).toBe('0 perc')
    expect(formatMinutes(59)).toBe('59 perc')
  })
  it('switches to hours with zero-padded minutes from 60', () => {
    expect(formatMinutes(60)).toBe('1 ó 00 p')
    expect(formatMinutes(125)).toBe('2 ó 05 p')
  })
  it('floors fractions and clamps negatives to zero', () => {
    expect(formatMinutes(12.9)).toBe('12 perc')
    expect(formatMinutes(-3)).toBe('0 perc')
  })
})
