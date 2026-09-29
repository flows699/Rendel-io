import { useMemo, useState } from 'react'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  aggregateBillsByPeriod,
  calcTotalTips,
  useOpenBills,
  useRecentPaidBills,
} from '@/features/billing'
import type { BillPeriod } from '@/features/billing'
import { startOfDay } from '@/features/dashboard'
import { useTables } from '@/features/tables'
import { useNow } from '@/hooks/useNow'
import { ErrorState } from '@/components/shared/ErrorState'
import { formatEur, formatHuf } from '@/lib/format'

type Filter = 'all' | 'paid' | 'open'

const FILTER_LABELS: Record<Filter, string> = {
  all: 'Mind',
  paid: 'Fizetett',
  open: 'Nyitott',
}

const PERIOD_LABELS: Record<BillPeriod, string> = {
  day: 'Nap',
  week: 'Hét',
  month: 'Hónap',
}

// How far back the paid-bill subscription reaches per period. The query is
// bounded on purpose: the page used to stream the entire bills collection.
const PERIOD_DAYS: Record<BillPeriod, number> = {
  day: 30,
  week: 26 * 7,
  month: 365,
}

const PERIOD_WINDOW_LABELS: Record<BillPeriod, string> = {
  day: 'az utolsó 30 nap',
  week: 'az utolsó 26 hét',
  month: 'az utolsó 12 hónap',
}

export function BillsPage() {
  const [filter, setFilter] = useState<Filter>('all')
  const [period, setPeriod] = useState<BillPeriod>('day')

  // Floored to the day boundary so the value — and therefore the subscription —
  // is stable within a day, and rolls over on its own at midnight.
  const dayStartMs = startOfDay(useNow()).getTime()
  const sinceMs = useMemo(
    () => dayStartMs - (PERIOD_DAYS[period] - 1) * 24 * 60 * 60 * 1000,
    [dayStartMs, period],
  )
  const { bills: paidBills, loading: paidLoading, error: paidError } = useRecentPaidBills(sinceMs)
  const { bills: openBills, loading: openLoading, error: openError } = useOpenBills()
  const { tables, loading: tablesLoading, error: tablesError } = useTables()

  const loading = paidLoading || openLoading || tablesLoading
  const error = paidError ?? openError ?? tablesError

  // Open bills are shown whatever their age; paid ones only inside the window.
  const bills = useMemo(() => [...openBills, ...paidBills], [openBills, paidBills])

  // Build a quick lookup: tableId → table number
  const tableNumberById = new Map(tables.map((t) => [t.id, t.number]))

  const filtered = bills.filter((b) => {
    if (filter === 'paid') return b.paid
    if (filter === 'open') return !b.paid
    return true
  })

  const totalRevenue = paidBills.reduce((sum, b) => sum + b.totalHuf, 0)
  const totalTips = calcTotalTips(paidBills)

  const summaries = useMemo(() => aggregateBillsByPeriod(bills, period), [bills, period])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Számlák"
        description={
          loading ? 'Bevétel és borravaló időszakonként.' : (
            <>
              Bevétel ({PERIOD_WINDOW_LABELS[period]}):{' '}
              <span className="font-semibold text-foreground tabular-nums">
                {formatHuf(totalRevenue)}
              </span>
              {' · '}
              Összes borravaló:{' '}
              <span className="font-semibold text-foreground tabular-nums">
                {formatHuf(totalTips)}
              </span>
            </>
          )
        }
        actions={
          <div className="flex overflow-hidden rounded-lg border bg-card text-sm">
            {(Object.keys(FILTER_LABELS) as Filter[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 transition-colors ${
                  filter === f
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted'
                }`}
              >
                {FILTER_LABELS[f]}
              </button>
            ))}
          </div>
        }
      />

      {/* ── Period summary section ── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
            Bevétel időszakonként
          </h2>
          {/* Period toggle */}
          <div className="flex overflow-hidden rounded-lg border bg-card text-sm">
            {(Object.keys(PERIOD_LABELS) as BillPeriod[]).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 transition-colors ${
                  period === p
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted'
                }`}
              >
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <ErrorState message="A számlák nem tölthetők be." error={error} />
        ) : loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3 text-left font-medium">Időszak</th>
                  <th className="px-4 py-3 text-right font-medium tabular-nums">Számlák</th>
                  <th className="px-4 py-3 text-right font-medium tabular-nums">Bevétel</th>
                  <th className="px-4 py-3 text-right font-medium tabular-nums">Borravaló</th>
                </tr>
              </thead>
              <tbody>
                {summaries.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                      Nincs adat
                    </td>
                  </tr>
                ) : (
                  summaries.map((s) => (
                    <tr key={s.key} className="border-b last:border-0 transition-colors hover:bg-muted/40">
                      <td className="px-4 py-3">{s.label}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{s.count}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium">
                        {formatHuf(s.totalHuf)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium">
                        {formatHuf(s.tipHuf)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Detailed bill list ── */}
      <div className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          Részletes számlák
        </h2>

        {error ? null : loading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3 text-left font-medium">Asztal</th>
                  <th className="px-4 py-3 text-right font-medium tabular-nums">Összeg</th>
                  <th className="px-4 py-3 text-right font-medium tabular-nums">Borravaló</th>
                  <th className="px-4 py-3 text-left font-medium">Állapot</th>
                  <th className="px-4 py-3 text-left font-medium">Létrehozva</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                      Nincs számla
                    </td>
                  </tr>
                ) : (
                  filtered.map((bill) => {
                    const tableNum = tableNumberById.get(bill.tableId)
                    const tableLabel = tableNum != null ? `${tableNum}. asztal` : bill.tableId
                    const createdAt =
                      bill.createdAt != null
                        ? bill.createdAt.toDate().toLocaleString('hu-HU')
                        : '—'
                    return (
                      <tr key={bill.id} className="border-b last:border-0 transition-colors hover:bg-muted/40">
                        <td className="px-4 py-3 font-medium">{tableLabel}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatHuf(bill.totalHuf)}
                          {/* Revenue is reported in HUF; the EUR line only says
                              what the guest actually handed over. */}
                          {bill.paymentCurrency === 'EUR' && bill.paidAmountMinor != null && (
                            <span className="ml-2 rounded border px-1.5 py-0.5 text-xs text-muted-foreground">
                              {formatEur(bill.paidAmountMinor)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatHuf(bill.tipHuf ?? 0)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge kind="bill" paid={bill.paid} />
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{createdAt}</td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
