import { describe, expect, it } from 'vitest'
import type { Table } from '@shared/types/firestore'
import { isTableNumberTaken, nextTableNumber } from './utils'

function makeTable(overrides: Partial<Table> & { id: string; number: number }): Table {
  return {
    capacity: 4,
    status: 'free',
    shape: 'rect',
    reservation: null,
    ...overrides,
  }
}

// ----- nextTableNumber -----

describe('nextTableNumber', () => {
  it('returns 1 when there are no tables', () => {
    expect(nextTableNumber([])).toBe(1)
  })

  it('returns max + 1 for a contiguous sequence', () => {
    const tables = [
      makeTable({ id: 'a', number: 1 }),
      makeTable({ id: 'b', number: 2 }),
      makeTable({ id: 'c', number: 3 }),
    ]
    expect(nextTableNumber(tables)).toBe(4)
  })

  it('returns max + 1 for a non-contiguous sequence (no gap-filling)', () => {
    const tables = [
      makeTable({ id: 'a', number: 1 }),
      makeTable({ id: 'b', number: 2 }),
      makeTable({ id: 'c', number: 5 }),
    ]
    // Gap at 3 and 4; result is max + 1 = 6
    expect(nextTableNumber(tables)).toBe(6)
  })

  it('handles a single table', () => {
    expect(nextTableNumber([makeTable({ id: 'a', number: 7 })])).toBe(8)
  })
})

// ----- isTableNumberTaken -----

describe('isTableNumberTaken', () => {
  const tables = [
    makeTable({ id: 'a', number: 1 }),
    makeTable({ id: 'b', number: 2 }),
    makeTable({ id: 'c', number: 3 }),
  ]

  it('returns true when the number belongs to another table', () => {
    expect(isTableNumberTaken(tables, 2)).toBe(true)
  })

  it('returns false when the number is free', () => {
    expect(isTableNumberTaken(tables, 5)).toBe(false)
  })

  it('returns false for empty table list', () => {
    expect(isTableNumberTaken([], 1)).toBe(false)
  })

  it('returns false when selfId matches — editing a table keeps its own number valid', () => {
    // Table 'b' has number 2; editing it with the same number should not be a conflict
    expect(isTableNumberTaken(tables, 2, 'b')).toBe(false)
  })

  it('returns true when selfId is set but the collision is with a DIFFERENT table', () => {
    // Table 'a' editing to number 2 (owned by 'b') is still a conflict
    expect(isTableNumberTaken(tables, 2, 'a')).toBe(true)
  })
})
