import { TableRoundIcon } from '@hugeicons/core-free-icons'
import { formatHuf, formatMinutes } from '@/lib/format'
import { cn } from '@/lib/utils'
import { TABLE_OPEN_WARN_MIN, type OpenTableSummary } from '../utils'
import { CardSkeleton, DashboardCard, EmptyNote } from './DashboardCard'

export function OpenTablesSection({ rows, loading }: { rows: OpenTableSummary[]; loading: boolean }) {
  const grandTotal = rows.reduce((sum, r) => sum + r.totalHuf, 0)

  return (
    <DashboardCard
      title="Nyitott asztalok"
      icon={TableRoundIcon}
      aside={
        !loading && rows.length > 0 ? (
          <span className="text-xs text-muted-foreground tabular-nums">
            {rows.length} asztal · {formatHuf(grandTotal)}
          </span>
        ) : undefined
      }
    >
      {loading ? (
        <CardSkeleton />
      ) : rows.length === 0 ? (
        <EmptyNote>Jelenleg nincs nyitott asztal</EmptyNote>
      ) : (
        <div className="-mx-5 -mb-5 overflow-x-auto border-t">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 text-left font-medium">Asztal</th>
                <th className="px-5 py-3 text-right font-medium">Nyitva</th>
                <th className="px-5 py-3 text-right font-medium">Tételek</th>
                <th className="px-5 py-3 text-right font-medium">Futó összeg</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const warn = r.minutesOpen >= TABLE_OPEN_WARN_MIN
                return (
                  <tr key={r.orderId} className="border-b last:border-0">
                    <td className="px-5 py-3 font-medium">
                      {r.tableNumber != null ? `${r.tableNumber}. asztal` : 'Törölt asztal'}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      <span
                        className={cn(
                          'rounded-md px-2 py-0.5',
                          warn && 'bg-warning/15 font-medium text-warning-foreground',
                        )}
                      >
                        {formatMinutes(r.minutesOpen)}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">
                      {r.itemCount} db
                    </td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums">
                      {formatHuf(r.totalHuf)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </DashboardCard>
  )
}
