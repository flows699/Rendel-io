import type { Order, OrderItem, Reservation, Table } from '@shared/types/firestore'

/** An order item together with the id of the order it lives under. */
export type DashboardItem = OrderItem & { orderId: string }
export type OpenOrder = Pick<Order, 'id' | 'tableId' | 'createdAt'>

// Warning thresholds for the live widgets, in minutes
export const NEW_ITEM_WARN_MIN = 10
export const READY_ITEM_WARN_MIN = 5
export const TABLE_OPEN_WARN_MIN = 120

type TimestampLike = { toDate(): Date } | null | undefined

/** Whole minutes elapsed since `ts`. A pending server timestamp (null) counts as just now. */
function minutesSince(ts: TimestampLike, now: Date): number {
  if (!ts) return 0
  return Math.max(0, Math.floor((now.getTime() - ts.toDate().getTime()) / 60_000))
}

export function startOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

/**
 * Lower bound (ms) for the dashboard's item query: today's midnight, or earlier
 * when a table was opened before midnight and is still open — its items must
 * count towards that table's running total.
 */
export function computeItemsSince(openOrders: OpenOrder[], dayStart: Date): number {
  let since = dayStart.getTime()
  for (const o of openOrders) {
    if (o.createdAt) since = Math.min(since, o.createdAt.toDate().getTime())
  }
  return since
}

export type BarQueueSummary = {
  newCount: number
  inProgressCount: number
  readyCount: number
  /** Age of the oldest item nobody has started yet; null when there is none. */
  oldestNewMin: number | null
  /** Longest a finished item has been waiting for the waiter; null when there is none. */
  oldestReadyMin: number | null
}

export function summarizeBarQueue(items: DashboardItem[], now: Date): BarQueueSummary {
  const summary: BarQueueSummary = {
    newCount: 0,
    inProgressCount: 0,
    readyCount: 0,
    oldestNewMin: null,
    oldestReadyMin: null,
  }
  for (const item of items) {
    if (item.status === 'new') {
      summary.newCount += item.quantity
      const age = minutesSince(item.createdAt, now)
      summary.oldestNewMin = Math.max(summary.oldestNewMin ?? 0, age)
    } else if (item.status === 'in_progress') {
      summary.inProgressCount += item.quantity
    } else if (item.status === 'ready') {
      summary.readyCount += item.quantity
      // The wait for service starts when the bartender finished the item
      const age = minutesSince(item.completedAt ?? item.createdAt, now)
      summary.oldestReadyMin = Math.max(summary.oldestReadyMin ?? 0, age)
    }
  }
  return summary
}

export type OpenTableSummary = {
  orderId: string
  tableId: string
  tableNumber: number | null
  minutesOpen: number
  itemCount: number
  totalHuf: number
}

/** One row per open order, the longest-open table first. */
export function buildOpenTables(
  orders: OpenOrder[],
  items: DashboardItem[],
  tables: Pick<Table, 'id' | 'number'>[],
  now: Date,
): OpenTableSummary[] {
  const tableNumbers = new Map(tables.map((t) => [t.id, t.number]))
  const itemsByOrder = new Map<string, DashboardItem[]>()
  for (const item of items) {
    if (item.status === 'cancelled') continue
    const list = itemsByOrder.get(item.orderId) ?? []
    list.push(item)
    itemsByOrder.set(item.orderId, list)
  }

  return orders
    .map((o) => {
      const orderItems = itemsByOrder.get(o.id) ?? []
      return {
        orderId: o.id,
        tableId: o.tableId,
        tableNumber: tableNumbers.get(o.tableId) ?? null,
        minutesOpen: minutesSince(o.createdAt, now),
        itemCount: orderItems.reduce((sum, i) => sum + i.quantity, 0),
        totalHuf: orderItems.reduce((sum, i) => sum + i.priceHufSnapshot * i.quantity, 0),
      }
    })
    .sort((a, b) => b.minutesOpen - a.minutesOpen)
}

export type TopProduct = {
  productId: string
  name: string
  quantity: number
  revenueHuf: number
}

/** Most ordered products since `dayStart` by quantity (then revenue). Cancelled items don't count. */
export function topProducts(items: DashboardItem[], dayStart: Date, limit = 5): TopProduct[] {
  const from = dayStart.getTime()
  const byProduct = new Map<string, TopProduct>()
  for (const item of items) {
    if (item.status === 'cancelled') continue
    // A pending server timestamp belongs to an item created just now
    if (item.createdAt && item.createdAt.toDate().getTime() < from) continue
    const entry = byProduct.get(item.productId) ?? {
      productId: item.productId,
      name: item.productNameSnapshot,
      quantity: 0,
      revenueHuf: 0,
    }
    entry.quantity += item.quantity
    entry.revenueHuf += item.priceHufSnapshot * item.quantity
    byProduct.set(item.productId, entry)
  }
  return [...byProduct.values()]
    .sort(
      (a, b) =>
        b.quantity - a.quantity ||
        b.revenueHuf - a.revenueHuf ||
        a.name.localeCompare(b.name, 'hu'),
    )
    .slice(0, limit)
}

/**
 * - `next`: the first reservation still ahead of us
 * - `upcoming`: later ones
 * - `late`: the time has passed but the table is still waiting in `reserved`
 * - `past`: the time has passed and the table moved on (guest seated or freed)
 */
export type ReservationState = 'next' | 'upcoming' | 'late' | 'past'

export type TodayReservation = {
  tableId: string
  tableNumber: number
  reservation: Reservation
  time: Date
  state: ReservationState
}

export function todaysReservations(tables: Table[], now: Date): TodayReservation[] {
  const dayStart = startOfDay(now).getTime()
  const dayEnd = dayStart + 24 * 60 * 60 * 1000

  const rows = tables
    .filter((t) => t.reservation != null)
    .map((t) => ({ table: t, reservation: t.reservation!, time: t.reservation!.time.toDate() }))
    .filter(({ time }) => time.getTime() >= dayStart && time.getTime() < dayEnd)
    .sort((a, b) => a.time.getTime() - b.time.getTime())

  let nextAssigned = false
  return rows.map(({ table, reservation, time }) => {
    let state: ReservationState
    if (time.getTime() > now.getTime()) {
      state = nextAssigned ? 'upcoming' : 'next'
      nextAssigned = true
    } else {
      state = table.status === 'reserved' ? 'late' : 'past'
    }
    return { tableId: table.id, tableNumber: table.number, reservation, time, state }
  })
}
