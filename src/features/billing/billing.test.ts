import { describe, expect, it } from 'vitest'
import type { Bill, OrderItem } from '@shared/types/firestore'
import { calcItemsTotal, calcItemTotal, filterUnassignedItems, isAllBillsPaid } from './utils'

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
