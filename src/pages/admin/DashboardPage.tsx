import { useMemo } from 'react'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import {
  Alert02Icon,
  Invoice03Icon,
  Money03Icon,
  TableRoundIcon,
  Wallet01Icon,
} from '@hugeicons/core-free-icons'
import { PageHeader } from '@/components/shared/PageHeader'
import { TABLE_STATUS_COLORS } from '@/components/shared/status-colors'
import { useAllBills, periodKey } from '@/features/billing'
import { useIngredients } from '@/features/ingredients'
import { useTables } from '@/features/tables'
import { formatHuf } from '@/lib/format'
import { cn } from '@/lib/utils'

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
      <PageHeader
        title="Áttekintés"
        description={new Intl.DateTimeFormat('hu-HU', { dateStyle: 'full' }).format(new Date())}
      />

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard
          label="Napi bevétel"
          icon={Money03Icon}
          value={billsLoading ? '…' : formatHuf(todayRevenue)}
          highlight={todayRevenue > 0}
        />
        <StatCard
          label="Mai számlák"
          icon={Invoice03Icon}
          value={billsLoading ? '…' : String(todayCount)}
          highlight={todayCount > 0}
        />
        <StatCard
          label="Nyitott számlák"
          icon={Wallet01Icon}
          value={billsLoading ? '…' : String(openCount)}
          sub={billsLoading ? undefined : openCount > 0 ? formatHuf(openTotal) : undefined}
          highlight={openCount > 0}
          danger
        />
        <StatCard
          label="Foglalt asztalok"
          icon={TableRoundIcon}
          value={tablesLoading ? '…' : `${occupiedCount} / ${tables.length}`}
          highlight={occupiedCount > 0}
        />
        <StatCard
          label="Alacsony készlet"
          icon={Alert02Icon}
          value={ingredientsLoading ? '…' : String(lowStockIngredients.length)}
          highlight={lowStockIngredients.length > 0}
          danger
        />
      </div>

      {/* ── 7-day revenue chart ── */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          Utolsó 7 nap bevétele
        </h2>
        {billsLoading ? (
          <div className="h-44 animate-pulse rounded-xl border bg-muted/30" />
        ) : !hasAnyRevenue ? (
          <div className="flex h-44 items-center justify-center rounded-xl border border-dashed bg-card text-sm text-muted-foreground">
            Nincs bevételi adat az elmúlt 7 napban
          </div>
        ) : (
          <div className="rounded-xl border bg-card p-5 shadow-xs">
            <div className="flex h-36 items-end gap-3">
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
          </div>
        )}
      </section>

      {/* ── Low-stock ingredients ── */}
      {!ingredientsLoading && lowStockIngredients.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Feltöltendő alapanyagok
          </h2>
          <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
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
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Nyitott asztalok
          </h2>
          <div className="flex flex-wrap gap-2">
            {tables
              .filter((t) => t.status === 'occupied')
              .map((t) => (
                <span
                  key={t.id}
                  className={cn(
                    'inline-flex items-center rounded-lg border px-3 py-1 text-sm font-medium',
                    TABLE_STATUS_COLORS.occupied,
                  )}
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
  icon,
  sub,
  highlight,
  danger,
}: {
  label: string
  value: string
  icon: IconSvgElement
  sub?: string
  highlight?: boolean
  danger?: boolean
}) {
  const alert = danger && highlight
  return (
    <div
      className={cn(
        'space-y-3 rounded-xl border p-5 shadow-xs',
        alert ? 'border-destructive/40 bg-destructive/5' : 'bg-card',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-lg',
            alert ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary',
          )}
        >
          <HugeiconsIcon icon={icon} size={18} strokeWidth={1.8} />
        </span>
      </div>
      <div className="space-y-0.5">
        <p className={cn('text-3xl font-semibold tracking-tight tabular-nums', alert && 'text-destructive')}>
          {value}
        </p>
        {sub != null && <p className="text-xs text-muted-foreground tabular-nums">{sub}</p>}
      </div>
    </div>
  )
}
