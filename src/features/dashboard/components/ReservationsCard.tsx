import { Calendar03Icon } from '@hugeicons/core-free-icons'
import { cn } from '@/lib/utils'
import type { TodayReservation } from '../utils'
import { CardSkeleton, DashboardCard, EmptyNote } from './DashboardCard'

const timeFmt = new Intl.DateTimeFormat('hu-HU', { hour: '2-digit', minute: '2-digit' })

export function ReservationsCard({ rows, loading }: { rows: TodayReservation[]; loading: boolean }) {
  return (
    <DashboardCard
      title="Mai foglalások"
      icon={Calendar03Icon}
      aside={
        !loading && rows.length > 0 ? (
          <span className="text-xs text-muted-foreground tabular-nums">{rows.length} db</span>
        ) : undefined
      }
    >
      {loading ? (
        <CardSkeleton />
      ) : rows.length === 0 ? (
        <EmptyNote>Ma nincs foglalás</EmptyNote>
      ) : (
        <ul className="-mx-2 space-y-1">
          {rows.map((r) => (
            <li
              key={r.tableId}
              className={cn(
                'flex items-center gap-3 rounded-lg px-2 py-2 text-sm',
                r.state === 'next' && 'bg-primary/10',
                r.state === 'past' && 'opacity-50',
              )}
            >
              <span className="w-12 shrink-0 font-semibold tabular-nums">{timeFmt.format(r.time)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{r.reservation.guestName}</p>
                {r.reservation.phone && (
                  <p className="truncate text-xs text-muted-foreground tabular-nums">{r.reservation.phone}</p>
                )}
              </div>
              <span className="shrink-0 text-muted-foreground">{r.tableNumber}. asztal</span>
              {r.state === 'next' && (
                <span className="shrink-0 rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                  Következő
                </span>
              )}
              {r.state === 'late' && (
                <span className="shrink-0 rounded-md bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-foreground">
                  Késik
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </DashboardCard>
  )
}
