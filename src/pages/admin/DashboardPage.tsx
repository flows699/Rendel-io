import { useMemo } from 'react'
import { useAllBills, periodKey } from '@/features/billing'
import { useBarItems } from '@/features/bar'
import { useIngredients } from '@/features/ingredients'
import { useTables } from '@/features/tables'
import { formatHuf } from '@/lib/format'

const UNIT_LABELS = { ml: 'ml', g: 'g', piece: 'db' } as const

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

export function DashboardPage() {
  const { tables, loading: tablesLoading } = useTables()
  const { ingredients, loading: ingredientsLoading } = useIngredients()
  const { bills, loading: billsLoading } = useAllBills()
  const { newItems, inProgressItems, loading: barLoading } = useBarItems()

  const occupiedCount = tables.filter((t) => t.status === 'occupied').length
  const lowStockIngredients = ingredients.filter(
    (ing) => ing.currentAmount < ing.lowStockThreshold,
  )

  const todayKey = periodKey(new Date(), 'day')

  // All paid bills with a known timestamp
  const paidBills = useMemo(
    () => bills.filter((b) => b.paid && b.createdAt != null),
    [bills],
  )

  // Today's paid bills
  const todayBills = useMemo(
    () => paidBills.filter((b) => periodKey(b.createdAt!.toDate(), 'day') === todayKey),
    [paidBills, todayKey],
  )
  const todayRevenue = todayBills.reduce((sum, b) => sum + b.totalHuf, 0)
  const todayCount = todayBills.length

  // Open (unpaid) bills
  const openBills = useMemo(() => bills.filter((b) => !b.paid), [bills])
  const openCount = openBills.length
  const openTotal = openBills.reduce((sum, b) => sum + b.totalHuf, 0)

  // Bar queue: items currently being prepared
  const barQueueCount = newItems.length + inProgressItems.length

  // 7-day bar chart data
  const last7Days = useMemo(() => buildLast7Days(), [])
  const revenueByDay = useMemo(() => {
    const map = new Map<string, number>()
    for (const bill of paidBills) {
      const key = periodKey(bill.createdAt!.toDate(), 'day')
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
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Áttekintés</h1>

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard
          label="Napi bevétel"
          value={billsLoading ? '…' : formatHuf(todayRevenue)}
          highlight={todayRevenue > 0}
        />
        <StatCard
          label="Mai számlák"
          value={billsLoading ? '…' : String(todayCount)}
          highlight={todayCount > 0}
        />
        <StatCard
          label="Nyitott számlák"
          value={billsLoading ? '…' : String(openCount)}
          sub={billsLoading ? undefined : openCount > 0 ? formatHuf(openTotal) : undefined}
          highlight={openCount > 0}
          danger
        />
        <StatCard
          label="Foglalt asztalok"
          value={tablesLoading ? '…' : `${occupiedCount} / ${tables.length}`}
          highlight={occupiedCount > 0}
        />
        <StatCard
          label="Alacsony készlet"
          value={ingredientsLoading ? '…' : String(lowStockIngredients.length)}
          highlight={lowStockIngredients.length > 0}
          danger
        />
        <StatCard
          label="Bárpult sor"
          value={barLoading ? '…' : String(barQueueCount)}
          highlight={barQueueCount > 0}
        />
      </div>

      {/* ── 7-day revenue chart ── */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          Utolsó 7 nap bevétele
        </h2>
        {billsLoading ? (
          <div className="h-32 rounded-lg border bg-muted/30 animate-pulse" />
        ) : !hasAnyRevenue ? (
          <div className="flex h-32 items-center justify-center rounded-lg border text-sm text-muted-foreground">
            Nincs bevételi adat az elmúlt 7 napban
          </div>
        ) : (
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-end gap-2 h-28">
              {chartData.map((d) => {
                const heightPct = Math.round((d.value / maxValue) * 100)
                return (
                  <div key={d.key} className="flex flex-1 flex-col items-center gap-1 h-full">
                    {/* bar column */}
                    <div className="relative flex w-full flex-1 items-end">
                      <div
                        title={formatHuf(d.value)}
                        style={{ height: `${heightPct}%` }}
                        className={[
                          'w-full rounded-t transition-all',
                          d.isToday ? 'bg-primary' : 'bg-primary/40',
                          heightPct === 0 ? 'min-h-[2px] opacity-20' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      />
                    </div>
                    {/* label */}
                    <span
                      className={[
                        'text-[10px] tabular-nums capitalize',
                        d.isToday ? 'font-bold text-primary' : 'text-muted-foreground',
                      ].join(' ')}
                    >
                      {d.shortLabel}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>

      {/* ── Low-stock ingredients ── */}
      {!ingredientsLoading && lowStockIngredients.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">Feltöltendő alapanyagok</h2>
          <div className="rounded-md border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="px-4 py-3 text-left font-medium">Alapanyag</th>
                  <th className="px-4 py-3 text-right font-medium tabular-nums">Készlet</th>
                  <th className="px-4 py-3 text-right font-medium tabular-nums">Min. szint</th>
                  <th className="px-4 py-3 text-right font-medium tabular-nums">Hiány</th>
                </tr>
              </thead>
              <tbody>
                {lowStockIngredients.map((ing) => (
                  <tr key={ing.id} className="border-b last:border-0 bg-destructive/5">
                    <td className="px-4 py-3 font-medium">{ing.name}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-destructive font-semibold">
                      {ing.currentAmount} {UNIT_LABELS[ing.baseUnit]}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {ing.lowStockThreshold} {UNIT_LABELS[ing.baseUnit]}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-destructive">
                      {ing.lowStockThreshold - ing.currentAmount} {UNIT_LABELS[ing.baseUnit]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ── Open tables ── */}
      {!tablesLoading && occupiedCount > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">Nyitott asztalok</h2>
          <div className="flex flex-wrap gap-2">
            {tables
              .filter((t) => t.status === 'occupied')
              .map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center rounded-md border border-amber-400 bg-amber-50 px-3 py-1 text-sm font-medium text-amber-800"
                >
                  {t.number}. asztal
                </span>
              ))}
          </div>
        </section>
      )}
    </div>
  )
}

function StatCard({
  label,
  value,
  sub,
  highlight,
  danger,
}: {
  label: string
  value: string
  sub?: string
  highlight?: boolean
  danger?: boolean
}) {
  return (
    <div
      className={[
        'rounded-lg border p-5 space-y-1',
        danger && highlight ? 'border-destructive/50 bg-destructive/5' : 'bg-card',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={[
          'text-3xl font-bold tabular-nums',
          danger && highlight ? 'text-destructive' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {value}
      </p>
      {sub != null && (
        <p className="text-xs text-muted-foreground tabular-nums">{sub}</p>
      )}
    </div>
  )
}
