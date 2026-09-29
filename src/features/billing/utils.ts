import type { Bill, OrderItem } from '@shared/types/firestore'

export function calcItemTotal(priceHufSnapshot: number, quantity: number): number {
  return priceHufSnapshot * quantity
}

export function calcItemsTotal(items: Pick<OrderItem, 'priceHufSnapshot' | 'quantity'>[]): number {
  return items.reduce((sum, i) => sum + calcItemTotal(i.priceHufSnapshot, i.quantity), 0)
}

export function filterUnassignedItems(items: OrderItem[]): OrderItem[] {
  return items.filter((i) => !i.billId)
}

// ----- Per-unit splitting (mennyiség szerinti bontás) -----
//
// An OrderItem is one line ("Sör × 3"), not one unit — so a partial split
// (2 of 3 beers onto bill A) requires shrinking the original doc's quantity
// and creating a new doc for the remainder (see api.ts:createBill). After a
// split, the same product/price can be spread across several docs; grouping
// by productId+price re-merges them for display and gives planAllocation a
// stable pool to consume from.

export interface UnassignedGroup {
  key: string
  productId: string
  productNameSnapshot: string
  priceHufSnapshot: number
  totalQuantity: number
  /** Member docs, sorted by id for deterministic allocation. */
  items: OrderItem[]
}

/** Groups still-unbilled items by product + snapshot price for display/allocation. */
export function groupUnassignedItems(items: OrderItem[]): UnassignedGroup[] {
  const map = new Map<string, UnassignedGroup>()
  for (const item of filterUnassignedItems(items)) {
    const key = `${item.productId}:${item.priceHufSnapshot}`
    const existing = map.get(key)
    if (existing) {
      existing.totalQuantity += item.quantity
      existing.items.push(item)
    } else {
      map.set(key, {
        key,
        productId: item.productId,
        productNameSnapshot: item.productNameSnapshot,
        priceHufSnapshot: item.priceHufSnapshot,
        totalQuantity: item.quantity,
        items: [item],
      })
    }
  }
  for (const group of map.values()) {
    group.items.sort((a, b) => a.id.localeCompare(b.id))
  }
  return Array.from(map.values())
}

export interface AllocationPlan {
  /** Docs consumed in full — their billId gets set, quantity untouched. */
  wholeItemIds: string[]
  /** At most one doc split: `take` goes to the new bill, `remain` stays on the original. */
  partial?: { itemId: string; take: number; remain: number }
}

/**
 * Picks which docs in `items` cover `quantity`: whole docs first (in the
 * given order), splitting at most one doc for the remainder. `quantity` is
 * clamped to the pool's total. Pass `group.items` for a deterministic plan.
 */
export function planAllocation(items: OrderItem[], quantity: number): AllocationPlan {
  const total = items.reduce((sum, i) => sum + i.quantity, 0)
  let remaining = Math.max(0, Math.min(quantity, total))

  const wholeItemIds: string[] = []
  let partial: AllocationPlan['partial']

  for (const item of items) {
    if (remaining <= 0) break
    if (item.quantity <= remaining) {
      wholeItemIds.push(item.id)
      remaining -= item.quantity
    } else {
      partial = { itemId: item.id, take: remaining, remain: item.quantity - remaining }
      remaining = 0
    }
  }

  return partial ? { wholeItemIds, partial } : { wholeItemIds }
}

/** Sum of the chosen per-group quantities, priced from each group's snapshot. */
export function calcSelectionTotal(
  groups: UnassignedGroup[],
  selection: Record<string, number>,
): number {
  return groups.reduce((sum, g) => {
    const n = Math.max(0, Math.min(selection[g.key] ?? 0, g.totalQuantity))
    return sum + g.priceHufSnapshot * n
  }, 0)
}

export function isAllBillsPaid(bills: Bill[], unassignedItems: OrderItem[]): boolean {
  return bills.length > 0 && unassignedItems.length === 0 && bills.every((b) => b.paid)
}

// ----- Tips (borravaló) -----

/**
 * Suggests a tip amount for a given percent of the bill total, rounded to the
 * nearest 10 HUF (money is always integer HUF, no floats).
 */
export function calcTipFromPercent(totalHuf: number, percent: number): number {
  return Math.round((totalHuf * percent) / 100 / 10) * 10
}

/** Sums tips across paid bills only; bills without tipHuf count as 0. */
export function calcTotalTips(bills: Bill[]): number {
  return bills.reduce((sum, b) => (b.paid ? sum + (b.tipHuf ?? 0) : sum), 0)
}

// ----- Period aggregation -----

export type BillPeriod = 'day' | 'week' | 'month'

export interface PeriodSummary {
  /** Sortable key: 'YYYY-MM-DD' | 'YYYY-Www' | 'YYYY-MM' */
  key: string
  /** Hungarian display label */
  label: string
  /** Number of paid bills in this period */
  count: number
  /** Total revenue from paid bills */
  totalHuf: number
  /** Total tips (borravaló) from paid bills */
  tipHuf: number
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

interface ISOWeekInfo {
  year: number
  week: number
  monday: Date
}

/**
 * Calculates ISO week info for a local date.
 * ISO weeks start on Monday; week 1 contains January 4th.
 */
function getISOWeekInfo(date: Date): ISOWeekInfo {
  // Monday=0 … Sunday=6
  const dayOfWeek = (date.getDay() + 6) % 7
  const monday = new Date(date)
  monday.setDate(date.getDate() - dayOfWeek)
  monday.setHours(0, 0, 0, 0)
  // The Thursday of this week determines the ISO year
  const thursday = new Date(monday)
  thursday.setDate(monday.getDate() + 3)
  const isoYear = thursday.getFullYear()
  // Monday of ISO week 1: the week that contains Jan 4 of the ISO year
  const jan4 = new Date(isoYear, 0, 4)
  const week1Monday = new Date(jan4)
  week1Monday.setDate(jan4.getDate() - (jan4.getDay() + 6) % 7)
  week1Monday.setHours(0, 0, 0, 0)
  const weekNum =
    Math.round((monday.getTime() - week1Monday.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1
  return { year: isoYear, week: weekNum, monday }
}

/** Returns a stable, sortable bucket key for a local date and the given period. */
export function periodKey(date: Date, period: BillPeriod): string {
  if (period === 'day') {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  }
  if (period === 'week') {
    const { year, week } = getISOWeekInfo(date)
    return `${year}-W${pad2(week)}`
  }
  // month
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
}

const huFmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('hu-HU', opts)

/** Returns a human-readable Hungarian label for the period that contains the given date. */
export function periodLabel(date: Date, period: BillPeriod): string {
  if (period === 'day') {
    return huFmt({ year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }).format(date)
  }
  if (period === 'week') {
    const { year, week, monday } = getISOWeekInfo(date)
    const sunday = new Date(monday)
    sunday.setDate(monday.getDate() + 6)
    const dayFmt = huFmt({ month: 'short', day: 'numeric' })
    return `${year}. ${week}. hét (${dayFmt.format(monday)} – ${dayFmt.format(sunday)})`
  }
  // month
  return huFmt({ year: 'numeric', month: 'long' }).format(date)
}

/**
 * Groups paid bills by the given period and returns summaries sorted newest-first.
 *
 * Buckets by `paidAt`, not `createdAt`: a bill opened yesterday and settled today
 * is today's revenue. Bills whose `paidAt` has not landed yet (pending
 * serverTimestamp) are skipped rather than booked to the wrong period.
 */
export function aggregateBillsByPeriod(bills: Bill[], period: BillPeriod): PeriodSummary[] {
  const map = new Map<string, PeriodSummary>()

  for (const bill of bills) {
    if (!bill.paid || bill.paidAt == null) continue
    const date = bill.paidAt.toDate()
    const key = periodKey(date, period)
    const existing = map.get(key)
    if (existing) {
      existing.count++
      existing.totalHuf += bill.totalHuf
      existing.tipHuf += bill.tipHuf ?? 0
    } else {
      map.set(key, {
        key,
        label: periodLabel(date, period),
        count: 1,
        totalHuf: bill.totalHuf,
        tipHuf: bill.tipHuf ?? 0,
      })
    }
  }

  // Descending by key (lexicographic = chronological for YYYY-MM-DD / YYYY-Www / YYYY-MM)
  return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key))
}
