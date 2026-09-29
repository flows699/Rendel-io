import { useMemo } from 'react'
import { Money03Icon } from '@hugeicons/core-free-icons'
import { periodKey } from '@/features/billing'
import { formatHuf } from '@/lib/format'
import type { Bill } from '@shared/types/firestore'
import { CardSkeleton, DashboardCard, EmptyNote } from './DashboardCard'

// Builds the last 7 days (today first) for the bar chart
function buildLast7Days(): { key: string; shortLabel: string; isToday: boolean }[] {
  const result = []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  for (let i = 0; i < 7; i++) {
    const d = new Date(today)
    d.setDate(today.getDate() - i)
    const key = periodKey(d, 'day')
    const shortLabel = new Intl.DateTimeFormat('hu-HU', { weekday: 'short' }).format(d)
    result.push({ key, shortLabel, isToday: i === 0 })
  }
  // reverse so chart shows oldest → newest (left → right)
  return result.reverse()
}

/** `paidBills` must all have a paidAt — revenue is booked when the bill was settled. */
export function RevenueChartCard({ paidBills, loading }: { paidBills: Bill[]; loading: boolean }) {
  const last7Days = useMemo(() => buildLast7Days(), [])
  const revenueByDay = useMemo(() => {
    const map = new Map<string, number>()
    for (const bill of paidBills) {
      const key = periodKey(bill.paidAt!.toDate(), 'day')
      map.set(key, (map.get(key) ?? 0) + bill.totalHuf)
    }
    return map
  }, [paidBills])

  const chartData = last7Days.map(({ key, shortLabel, isToday }) => ({
    key,
    shortLabel,
    isToday,
    value: revenueByDay.get(key) ?? 0,
  }))
  const maxValue = Math.max(...chartData.map((d) => d.value), 1)
  const hasAnyRevenue = chartData.some((d) => d.value > 0)

  return (
    <DashboardCard title="Utolsó 7 nap bevétele" icon={Money03Icon}>
      {loading ? (
        <CardSkeleton />
      ) : !hasAnyRevenue ? (
        <EmptyNote>Nincs bevételi adat az elmúlt 7 napban</EmptyNote>
      ) : (
        <div className="flex h-40 items-end gap-3 pt-4">
          {chartData.map((d) => {
            const heightPct = Math.round((d.value / maxValue) * 100)
            return (
              <div key={d.key} className="group flex h-full flex-1 flex-col items-center gap-1.5">
                {/* bar column */}
                <div className="relative flex w-full flex-1 items-end">
                  {/* value shown on hover/focus so the bars stay clean at rest */}
                  <span className="pointer-events-none absolute inset-x-0 -top-1 -translate-y-full text-center text-[10px] font-medium tabular-nums text-foreground opacity-0 transition-opacity group-hover:opacity-100">
                    {d.value > 0 ? formatHuf(d.value) : ''}
                  </span>
                  <div
                    title={formatHuf(d.value)}
                    style={{ height: `${heightPct}%` }}
                    className={[
                      'w-full rounded-t-md transition-all',
                      d.isToday ? 'bg-chart-1' : 'bg-chart-3 group-hover:bg-chart-2',
                      heightPct === 0 ? 'min-h-[2px] opacity-20' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                </div>
                {/* label */}
                <span
                  className={[
                    'text-xs tabular-nums capitalize',
                    d.isToday ? 'font-bold text-primary' : 'text-muted-foreground',
                  ].join(' ')}
                >
                  {d.shortLabel}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </DashboardCard>
  )
}
