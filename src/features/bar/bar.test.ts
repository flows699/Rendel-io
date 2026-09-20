import { describe, expect, it } from 'vitest'
import { groupByTable } from './utils'
import type { BarItem } from './hooks/useBarItems'

function item(id: string, tableNumber: number): BarItem {
  return {
    id,
    orderId: 'o-' + id,
    tableNumber,
    productId: 'p1',
    productNameSnapshot: 'Mojito',
    priceHufSnapshot: 1500,
    quantity: 1,
    status: 'new',
    createdAt: null as never,
  }
}

describe('groupByTable', () => {
  it('returns an empty array for no items', () => {
    expect(groupByTable([])).toEqual([])
  })

  it('groups items by table number', () => {
    const groups = groupByTable([item('a', 3), item('b', 1), item('c', 3)])
    expect(groups).toHaveLength(2)
    expect(groups[0].tableNumber).toBe(1)
    expect(groups[1].tableNumber).toBe(3)
    expect(groups[1].items.map((i) => i.id)).toEqual(['a', 'c'])
  })

  it('orders groups by table number ascending', () => {
    const groups = groupByTable([item('a', 10), item('b', 2), item('c', 7)])
    expect(groups.map((g) => g.tableNumber)).toEqual([2, 7, 10])
  })

  it('preserves the incoming order inside a group (createdAt order of the query)', () => {
    const groups = groupByTable([item('first', 5), item('second', 5), item('third', 5)])
    expect(groups[0].items.map((i) => i.id)).toEqual(['first', 'second', 'third'])
  })

  it('keeps every item — no drops across groups', () => {
    const items = [item('a', 1), item('b', 2), item('c', 1), item('d', 3)]
    const total = groupByTable(items).reduce((sum, g) => sum + g.items.length, 0)
    expect(total).toBe(items.length)
  })
})
