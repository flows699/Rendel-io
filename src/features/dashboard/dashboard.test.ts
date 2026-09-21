import { describe, expect, it } from 'vitest'
import type { OrderItem, Table } from '@shared/types/firestore'
import {
  buildOpenTables,
  computeItemsSince,
  startOfDay,
  summarizeBarQueue,
  todaysReservations,
  topProducts,
  type DashboardItem,
  type OpenOrder,
} from './utils'

// Fixed "now": 2026-09-21 20:00 local time
const NOW = new Date(2026, 8, 21, 20, 0)
const DAY_START = startOfDay(NOW)

function ts(date: Date) {
  const ms = date.getTime()
  return { seconds: Math.floor(ms / 1000), nanoseconds: 0, toDate: () => new Date(ms) }
}
function minutesAgo(min: number) {
  return ts(new Date(NOW.getTime() - min * 60_000))
}

function item(overrides: Partial<DashboardItem> = {}): DashboardItem {
  return {
    id: 'i1',
    orderId: 'o1',
    productId: 'p1',
    productNameSnapshot: 'Mojito',
    priceHufSnapshot: 2000,
    quantity: 1,
    status: 'new' as OrderItem['status'],
    createdAt: minutesAgo(5),
    ...overrides,
  }
}

function table(overrides: Partial<Table> = {}): Table {
  return { id: 't1', number: 1, capacity: 4, status: 'free', reservation: null, ...overrides }
}

describe('computeItemsSince', () => {
  it('is midnight when there is no open order', () => {
    expect(computeItemsSince([], DAY_START)).toBe(DAY_START.getTime())
  })

  it('reaches back to a table opened before midnight', () => {
    const yesterday = new Date(2026, 8, 20, 23, 30)
    const orders: OpenOrder[] = [
      { id: 'o1', tableId: 't1', createdAt: ts(yesterday) },
      { id: 'o2', tableId: 't2', createdAt: minutesAgo(10) },
    ]
    expect(computeItemsSince(orders, DAY_START)).toBe(yesterday.getTime())
  })

  it('ignores orders whose server timestamp is still pending', () => {
    const orders: OpenOrder[] = [{ id: 'o1', tableId: 't1', createdAt: null }]
    expect(computeItemsSince(orders, DAY_START)).toBe(DAY_START.getTime())
  })
})

describe('summarizeBarQueue', () => {
  it('returns zeros and nulls for an empty queue', () => {
    expect(summarizeBarQueue([], NOW)).toEqual({
      newCount: 0,
      inProgressCount: 0,
      readyCount: 0,
      oldestNewMin: null,
      oldestReadyMin: null,
    })
  })

  it('counts quantities per status and ignores served / cancelled items', () => {
    const summary = summarizeBarQueue(
      [
        item({ status: 'new', quantity: 2 }),
        item({ status: 'in_progress', quantity: 3 }),
        item({ status: 'ready' }),
        item({ status: 'served', quantity: 9 }),
        item({ status: 'cancelled', quantity: 9 }),
      ],
      NOW,
    )
    expect(summary.newCount).toBe(2)
    expect(summary.inProgressCount).toBe(3)
    expect(summary.readyCount).toBe(1)
  })

  it('reports the oldest new item', () => {
    const summary = summarizeBarQueue(
      [item({ createdAt: minutesAgo(3) }), item({ createdAt: minutesAgo(14) })],
      NOW,
    )
    expect(summary.oldestNewMin).toBe(14)
  })

  it('measures ready items from completedAt, not createdAt', () => {
    const summary = summarizeBarQueue(
      [item({ status: 'ready', createdAt: minutesAgo(30), completedAt: minutesAgo(6) })],
      NOW,
    )
    expect(summary.oldestReadyMin).toBe(6)
  })

  it('treats a pending timestamp as just created', () => {
    expect(summarizeBarQueue([item({ createdAt: null })], NOW).oldestNewMin).toBe(0)
  })
})

describe('buildOpenTables', () => {
  const tables = [table({ id: 't1', number: 1 }), table({ id: 't2', number: 7 })]

  it('returns an empty list with no open orders', () => {
    expect(buildOpenTables([], [item()], tables, NOW)).toEqual([])
  })

  it('sums the running total and item count, skipping cancelled items', () => {
    const orders: OpenOrder[] = [{ id: 'o1', tableId: 't1', createdAt: minutesAgo(45) }]
    const items = [
      item({ quantity: 2, priceHufSnapshot: 1500 }),
      item({ status: 'served', priceHufSnapshot: 900 }),
      item({ status: 'cancelled', quantity: 5 }),
      item({ orderId: 'other', quantity: 4 }),
    ]
    expect(buildOpenTables(orders, items, tables, NOW)).toEqual([
      { orderId: 'o1', tableId: 't1', tableNumber: 1, minutesOpen: 45, itemCount: 3, totalHuf: 3900 },
    ])
  })

  it('puts the longest-open table first, including one opened before midnight', () => {
    const orders: OpenOrder[] = [
      { id: 'o1', tableId: 't1', createdAt: minutesAgo(20) },
      { id: 'o2', tableId: 't2', createdAt: ts(new Date(2026, 8, 20, 23, 0)) },
    ]
    const rows = buildOpenTables(orders, [], tables, NOW)
    expect(rows.map((r) => r.tableNumber)).toEqual([7, 1])
    expect(rows[0].minutesOpen).toBe(21 * 60)
  })

  it('keeps a row whose table was deleted, with a null number', () => {
    const orders: OpenOrder[] = [{ id: 'o1', tableId: 'gone', createdAt: minutesAgo(1) }]
    expect(buildOpenTables(orders, [], tables, NOW)[0].tableNumber).toBeNull()
  })
})

describe('topProducts', () => {
  it('returns an empty list for no items', () => {
    expect(topProducts([], DAY_START)).toEqual([])
  })

  it('aggregates by product and orders by quantity', () => {
    const result = topProducts(
      [
        item({ productId: 'a', productNameSnapshot: 'Mojito', quantity: 1 }),
        item({ productId: 'b', productNameSnapshot: 'Sör', quantity: 3, priceHufSnapshot: 1000 }),
        item({ productId: 'a', productNameSnapshot: 'Mojito', quantity: 1 }),
      ],
      DAY_START,
    )
    expect(result).toEqual([
      { productId: 'b', name: 'Sör', quantity: 3, revenueHuf: 3000 },
      { productId: 'a', name: 'Mojito', quantity: 2, revenueHuf: 4000 },
    ])
  })

  it('breaks quantity ties by revenue', () => {
    const result = topProducts(
      [
        item({ productId: 'cheap', priceHufSnapshot: 500 }),
        item({ productId: 'dear', priceHufSnapshot: 3000 }),
      ],
      DAY_START,
    )
    expect(result.map((p) => p.productId)).toEqual(['dear', 'cheap'])
  })

  it('skips cancelled items and items from before midnight', () => {
    const result = topProducts(
      [
        item({ productId: 'a', status: 'cancelled' }),
        item({ productId: 'b', createdAt: ts(new Date(2026, 8, 20, 23, 50)) }),
        item({ productId: 'c', status: 'served' }),
      ],
      DAY_START,
    )
    expect(result.map((p) => p.productId)).toEqual(['c'])
  })

  it('respects the limit', () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => item({ productId: id }))
    expect(topProducts(items, DAY_START, 2)).toHaveLength(2)
  })
})

describe('todaysReservations', () => {
  function reserved(id: string, at: Date, status: Table['status'] = 'reserved') {
    return table({ id, number: Number(id.slice(1)), status, reservation: { guestName: id, time: ts(at) } })
  }

  it('returns an empty list when nothing is reserved today', () => {
    const tomorrow = new Date(2026, 8, 22, 19, 0)
    expect(todaysReservations([table(), reserved('t2', tomorrow)], NOW)).toEqual([])
  })

  it('sorts by time and marks the first upcoming one as next', () => {
    const rows = todaysReservations(
      [reserved('t3', new Date(2026, 8, 21, 22, 0)), reserved('t2', new Date(2026, 8, 21, 21, 0))],
      NOW,
    )
    expect(rows.map((r) => [r.tableNumber, r.state])).toEqual([
      [2, 'next'],
      [3, 'upcoming'],
    ])
  })

  it('flags a passed reservation as late while the table is still reserved', () => {
    const rows = todaysReservations(
      [
        reserved('t1', new Date(2026, 8, 21, 19, 30)),
        reserved('t2', new Date(2026, 8, 21, 18, 0), 'occupied'),
      ],
      NOW,
    )
    expect(rows.map((r) => [r.tableNumber, r.state])).toEqual([
      [2, 'past'],
      [1, 'late'],
    ])
  })
})
