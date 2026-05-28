import { describe, expect, it } from 'vitest'
import { formatHuf } from './format'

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
