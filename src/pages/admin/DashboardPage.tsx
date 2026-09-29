import { useMemo } from 'react'
import {
  Alert02Icon,
  Invoice03Icon,
  Money03Icon,
  TableRoundIcon,
  Wallet01Icon,
} from '@hugeicons/core-free-icons'
import { PageHeader } from '@/components/shared/PageHeader'
import { periodKey, useOpenBills, useRecentPaidBills } from '@/features/billing'
import {
  BarQueueCard,
  buildOpenTables,
  LowStockSection,
  OpenTablesSection,
  ReservationsCard,
  RevenueChartCard,
  startOfDay,
  StatCard,
  summarizeBarQueue,
  todaysReservations,
  topProducts,
  TopProductsCard,
  useDashboardLive,
} from '@/features/dashboard'
import { useIngredients } from '@/features/ingredients'
import { useTables } from '@/features/tables'
import { useNow } from '@/hooks/useNow'
import { ErrorState } from '@/components/shared/ErrorState'
import { formatHuf } from '@/lib/format'

export function DashboardPage() {
  // Ticks every 30 s so waiting times and the "today" boundary stay current
  const now = useNow()
  const dayStartMs = startOfDay(now).getTime()

  const { tables, loading: tablesLoading, error: tablesError } = useTables()
  const { ingredients, loading: ingredientsLoading, error: ingredientsError } = useIngredients()
  // Seven days back: enough for the revenue chart, and bounded instead of the
  // whole bills collection. Open bills come from their own, naturally small query.
  const chartSinceMs = dayStartMs - 6 * 24 * 60 * 60 * 1000
  const { bills: paidBills, loading: paidLoading, error: paidError } = useRecentPaidBills(chartSinceMs)
  const { bills: openBills, loading: openLoading, error: openError } = useOpenBills()
  const { orders, items, loading: liveLoading, error: liveError } = useDashboardLive(dayStartMs)

  // Any one failed subscription leaves the whole overview misleading — a stat
  // card reading 0 Ft is worse than an honest error.
  const billsLoading = paidLoading || openLoading
  const error = tablesError ?? ingredientsError ?? paidError ?? openError ?? liveError

  const occupiedCount = tables.filter((t) => t.status === 'occupied').length
  const lowStockIngredients = ingredients.filter(
    (ing) => ing.currentAmount < ing.lowStockThreshold,
  )

  const todayKey = periodKey(now, 'day')

  // Today's paid bills, keyed on when they were settled — a bill opened
  // yesterday and paid today belongs to today.
  const todayBills = useMemo(
    () => paidBills.filter((b) => b.paidAt != null && periodKey(b.paidAt.toDate(), 'day') === todayKey),
    [paidBills, todayKey],
  )
  const todayRevenue = todayBills.reduce((sum, b) => sum + b.totalHuf, 0)
  const todayCount = todayBills.length

  const openCount = openBills.length
  const openTotal = openBills.reduce((sum, b) => sum + b.totalHuf, 0)

  const barQueue = useMemo(() => summarizeBarQueue(items, now), [items, now])
  const openTables = useMemo(
    () => buildOpenTables(orders, items, tables, now),
    [orders, items, tables, now],
  )
  const reservations = useMemo(() => todaysReservations(tables, now), [tables, now])
  const top = useMemo(() => topProducts(items, new Date(dayStartMs)), [items, dayStartMs])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Áttekintés"
        description={new Intl.DateTimeFormat('hu-HU', { dateStyle: 'full' }).format(now)}
      />

      {error && <ErrorState message="Az áttekintés adatai nem tölthetők be." error={error} />}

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

      {/* ── What needs attention right now ── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <BarQueueCard summary={barQueue} loading={liveLoading} />
        <ReservationsCard rows={reservations} loading={tablesLoading} />
      </div>

      <OpenTablesSection rows={openTables} loading={liveLoading || tablesLoading} />

      {/* ── How the day is going ── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <RevenueChartCard paidBills={paidBills} loading={billsLoading} />
        <TopProductsCard rows={top} loading={liveLoading} />
      </div>

      {!ingredientsLoading && <LowStockSection ingredients={lowStockIngredients} />}
    </div>
  )
}
