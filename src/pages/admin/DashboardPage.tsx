import { useMemo } from 'react'
import {
  Alert02Icon,
  Invoice03Icon,
  Money03Icon,
  TableRoundIcon,
  Wallet01Icon,
} from '@hugeicons/core-free-icons'
import { PageHeader } from '@/components/shared/PageHeader'
import { useAllBills, periodKey } from '@/features/billing'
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
import { formatHuf } from '@/lib/format'

export function DashboardPage() {
  // Ticks every 30 s so waiting times and the "today" boundary stay current
  const now = useNow()
  const dayStartMs = startOfDay(now).getTime()

  const { tables, loading: tablesLoading } = useTables()
  const { ingredients, loading: ingredientsLoading } = useIngredients()
  const { bills, loading: billsLoading } = useAllBills()
  const { orders, items, loading: liveLoading } = useDashboardLive(dayStartMs)

  const occupiedCount = tables.filter((t) => t.status === 'occupied').length
  const lowStockIngredients = ingredients.filter(
    (ing) => ing.currentAmount < ing.lowStockThreshold,
  )

  const todayKey = periodKey(now, 'day')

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
