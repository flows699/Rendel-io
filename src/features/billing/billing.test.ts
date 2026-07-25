import { describe, expect, it } from 'vitest'
import type { Bill, OrderItem } from '@shared/types/firestore'
import type { Timestamp } from 'firebase/firestore'
import {
  aggregateBillsByPeriod,
  calcItemsTotal,
  calcItemTotal,
  calcTipFromPercent,
  calcTotalTips,
  filterUnassignedItems,
  isAllBillsPaid,
  periodKey,
} from './utils'

/** Minimal Timestamp stub — only toDate() is needed by the aggregation logic. */
function ts(date: Date): Timestamp {
  return { toDate: () => date } as unknown as Timestamp
}

function makeItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: 'item-1',
    productId: 'prod-1',
    productNameSnapshot: 'Mojito',
    priceHufSnapshot: 1500,
    quantity: 1,
    status: 'served',
    createdAt: null,
    ...overrides,
  }
}

function makeBill(overrides: Partial<Bill> = {}): Bill {
  return {
    id: 'bill-1',
    tableId: 'table-1',
    orderId: 'order-1',
    itemIds: [],
    totalHuf: 0,
    paid: false,
    createdAt: null,
    ...overrides,
  }
}

describe('calcItemTotal', () => {
  it('price × 1', () => expect(calcItemTotal(1500, 1)).toBe(1500))
  it('price × quantity', () => expect(calcItemTotal(1500, 3)).toBe(4500))
  it('zero price', () => expect(calcItemTotal(0, 5)).toBe(0))
  it('quantity = 0', () => expect(calcItemTotal(1500, 0)).toBe(0))
})

describe('calcItemsTotal', () => {
  it('empty list returns 0', () => expect(calcItemsTotal([])).toBe(0))
  it('single item', () => expect(calcItemsTotal([makeItem()])).toBe(1500))
  it('multiple items of different prices', () => {
    const items = [
      makeItem({ priceHufSnapshot: 1500, quantity: 2 }),
      makeItem({ id: 'item-2', priceHufSnapshot: 2000, quantity: 1 }),
    ]
    expect(calcItemsTotal(items)).toBe(5000)
  })
  it('bill splitting — two groups sum to total', () => {
    const groupA = [
      makeItem({ id: 'a1', priceHufSnapshot: 1500, quantity: 1 }),
      makeItem({ id: 'a2', priceHufSnapshot: 2000, quantity: 1 }),
    ]
    const groupB = [
      makeItem({ id: 'b1', priceHufSnapshot: 1000, quantity: 2 }),
    ]
    const all = [...groupA, ...groupB]
    expect(calcItemsTotal(groupA) + calcItemsTotal(groupB)).toBe(calcItemsTotal(all))
  })
})

describe('filterUnassignedItems', () => {
  it('returns all items when none has billId', () => {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' })]
    expect(filterUnassignedItems(items)).toHaveLength(2)
  })
  it('excludes items with billId', () => {
    const items = [
      makeItem({ id: 'a', billId: 'bill-1' }),
      makeItem({ id: 'b' }),
    ]
    expect(filterUnassignedItems(items)).toHaveLength(1)
    expect(filterUnassignedItems(items)[0]!.id).toBe('b')
  })
  it('empty input returns empty', () => {
    expect(filterUnassignedItems([])).toHaveLength(0)
  })
})

describe('isAllBillsPaid', () => {
  it('false when no bills', () => {
    expect(isAllBillsPaid([], [])).toBe(false)
  })
  it('false when unassigned items remain', () => {
    const bill = makeBill({ paid: true })
    const unassigned = [makeItem()]
    expect(isAllBillsPaid([bill], unassigned)).toBe(false)
  })
  it('false when a bill is not paid', () => {
    const bills = [makeBill({ paid: true }), makeBill({ id: 'bill-2', paid: false })]
    expect(isAllBillsPaid(bills, [])).toBe(false)
  })
  it('true when all bills paid and no unassigned items', () => {
    const bills = [makeBill({ paid: true }), makeBill({ id: 'bill-2', paid: true })]
    expect(isAllBillsPaid(bills, [])).toBe(true)
  })
})

// ----- Tips (borravaló) -----

describe('calcTipFromPercent', () => {
  it('0% is always 0', () => expect(calcTipFromPercent(4500, 0)).toBe(0))
  it('10% of 4500 rounds to nearest 10', () => expect(calcTipFromPercent(4500, 10)).toBe(450))
  it('15% of 4500 rounds to nearest 10', () => {
    // 4500 * 0.15 = 675 → already a multiple of 10? no, rounds to 680
    expect(calcTipFromPercent(4500, 15)).toBe(680)
  })
  it('20% of 4500', () => expect(calcTipFromPercent(4500, 20)).toBe(900))
  it('rounds a non-multiple-of-10 result', () => {
    // 1333 * 0.10 = 133.3 → rounds to nearest 10 = 130
    expect(calcTipFromPercent(1333, 10)).toBe(130)
  })
  it('zero total yields zero tip', () => expect(calcTipFromPercent(0, 20)).toBe(0))
})

describe('calcTotalTips', () => {
  it('empty list returns 0', () => expect(calcTotalTips([])).toBe(0))
  it('ignores unpaid bills', () => {
    const bills = [makeBill({ paid: false, tipHuf: 500 })]
    expect(calcTotalTips(bills)).toBe(0)
  })
  it('treats missing tipHuf as 0', () => {
    const bills = [makeBill({ id: 'a', paid: true }), makeBill({ id: 'b', paid: true, tipHuf: 300 })]
    expect(calcTotalTips(bills)).toBe(300)
  })
  it('sums tips across multiple paid bills', () => {
    const bills = [
      makeBill({ id: 'a', paid: true, tipHuf: 500 }),
      makeBill({ id: 'b', paid: true, tipHuf: 250 }),
      makeBill({ id: 'c', paid: false, tipHuf: 1000 }),
    ]
    expect(calcTotalTips(bills)).toBe(750)
  })
})

// ----- periodKey -----

describe('periodKey – day', () => {
  it('returns YYYY-MM-DD', () => {
    expect(periodKey(new Date(2026, 4, 29), 'day')).toBe('2026-05-29')
  })
  it('pads single-digit month and day', () => {
    expect(periodKey(new Date(2026, 0, 5), 'day')).toBe('2026-01-05')
  })
  it('Dec 31 and Jan 1 fall in different day buckets', () => {
    expect(periodKey(new Date(2024, 11, 31), 'day')).toBe('2024-12-31')
    expect(periodKey(new Date(2025, 0, 1), 'day')).toBe('2025-01-01')
  })
})

describe('periodKey – week (ISO, Monday-start)', () => {
  it('a Monday starts a new ISO week', () => {
    // Dec 30, 2024 is a Monday → ISO week 1 of 2025
    expect(periodKey(new Date(2024, 11, 30), 'week')).toBe('2025-W01')
  })
  it('the preceding Sunday belongs to the previous ISO week', () => {
    // Dec 29, 2024 is a Sunday → ISO week 52 of 2024
    expect(periodKey(new Date(2024, 11, 29), 'week')).toBe('2024-W52')
  })
  it('all days of the same week share the same key', () => {
    // Week of May 26 – Jun 1, 2025
    const keys = [
      new Date(2025, 4, 26), // Mon
      new Date(2025, 4, 28), // Wed
      new Date(2025, 5, 1),  // Sun
    ].map((d) => periodKey(d, 'week'))
    expect(new Set(keys).size).toBe(1)
  })
  it('pads week number to two digits', () => {
    expect(periodKey(new Date(2026, 0, 5), 'week')).toMatch(/^2026-W0\d$/)
  })
})

describe('periodKey – month', () => {
  it('returns YYYY-MM', () => {
    expect(periodKey(new Date(2026, 4, 29), 'month')).toBe('2026-05')
  })
  it('Dec and Jan of next year are different buckets', () => {
    expect(periodKey(new Date(2024, 11, 31), 'month')).toBe('2024-12')
    expect(periodKey(new Date(2025, 0, 1), 'month')).toBe('2025-01')
  })
})

// ----- aggregateBillsByPeriod -----

function paidBill(id: string, date: Date, totalHuf: number, tipHuf = 0): Bill {
  return makeBill({ id, paid: true, totalHuf, tipHuf, createdAt: ts(date) })
}

describe('aggregateBillsByPeriod', () => {
  it('returns [] for empty input', () => {
    expect(aggregateBillsByPeriod([], 'day')).toEqual([])
  })
  it('skips unpaid bills', () => {
    const bills = [
      paidBill('p1', new Date(2026, 4, 29), 1000),
      makeBill({ id: 'u1', paid: false, totalHuf: 500, createdAt: ts(new Date(2026, 4, 29)) }),
    ]
    const result = aggregateBillsByPeriod(bills, 'day')
    expect(result).toHaveLength(1)
    expect(result[0]!.totalHuf).toBe(1000)
  })
  it('skips bills with null createdAt', () => {
    const bills = [
      paidBill('p1', new Date(2026, 4, 29), 1000),
      makeBill({ id: 'n1', paid: true, totalHuf: 500, createdAt: null }),
    ]
    expect(aggregateBillsByPeriod(bills, 'day')).toHaveLength(1)
  })
  it('merges bills from the same day', () => {
    const bills = [
      paidBill('a', new Date(2026, 4, 29, 10, 0), 1000),
      paidBill('b', new Date(2026, 4, 29, 20, 0), 2000),
    ]
    const result = aggregateBillsByPeriod(bills, 'day')
    expect(result).toHaveLength(1)
    expect(result[0]!.count).toBe(2)
    expect(result[0]!.totalHuf).toBe(3000)
  })
  it('keeps bills from different days in separate rows', () => {
    const bills = [
      paidBill('a', new Date(2026, 4, 29), 1000),
      paidBill('b', new Date(2026, 4, 28), 2000),
    ]
    expect(aggregateBillsByPeriod(bills, 'day')).toHaveLength(2)
  })
  it('sorts results newest-first by key', () => {
    const bills = [
      paidBill('a', new Date(2026, 4, 27), 100),
      paidBill('b', new Date(2026, 4, 29), 200),
      paidBill('c', new Date(2026, 4, 28), 300),
    ]
    const keys = aggregateBillsByPeriod(bills, 'day').map((s) => s.key)
    expect(keys).toEqual(['2026-05-29', '2026-05-28', '2026-05-27'])
  })
  it('groups by week correctly (ISO Monday-start)', () => {
    // Dec 30, 2024 (Mon) and Jan 1, 2025 (Wed) are both in 2025-W01
    const bills = [
      paidBill('a', new Date(2024, 11, 30), 1000),
      paidBill('b', new Date(2025, 0, 1), 2000),
      // Dec 29, 2024 (Sun) is in 2024-W52
      paidBill('c', new Date(2024, 11, 29), 500),
    ]
    const result = aggregateBillsByPeriod(bills, 'week')
    expect(result).toHaveLength(2)
    expect(result[0]!.key).toBe('2025-W01')
    expect(result[0]!.totalHuf).toBe(3000)
    expect(result[1]!.key).toBe('2024-W52')
  })
  it('groups by month', () => {
    const bills = [
      paidBill('a', new Date(2026, 4, 1), 1000),
      paidBill('b', new Date(2026, 4, 31), 2000),
      paidBill('c', new Date(2026, 3, 15), 500),
    ]
    const result = aggregateBillsByPeriod(bills, 'month')
    expect(result).toHaveLength(2)
    expect(result[0]!.key).toBe('2026-05')
    expect(result[0]!.totalHuf).toBe(3000)
    expect(result[1]!.key).toBe('2026-04')
  })
  it('sums tipHuf per bucket alongside totalHuf', () => {
    const bills = [
      paidBill('a', new Date(2026, 4, 29, 10, 0), 1000, 100),
      paidBill('b', new Date(2026, 4, 29, 20, 0), 2000, 250),
    ]
    const result = aggregateBillsByPeriod(bills, 'day')
    expect(result).toHaveLength(1)
    expect(result[0]!.totalHuf).toBe(3000)
    expect(result[0]!.tipHuf).toBe(350)
  })
  it('treats bills without tipHuf as 0 in aggregation', () => {
    const bills = [
      paidBill('a', new Date(2026, 4, 29), 1000, 100),
      makeBill({ id: 'b', paid: true, totalHuf: 500, createdAt: ts(new Date(2026, 4, 29)) }),
    ]
    const result = aggregateBillsByPeriod(bills, 'day')
    expect(result[0]!.tipHuf).toBe(100)
  })
})
