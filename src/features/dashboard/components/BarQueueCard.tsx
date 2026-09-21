import { DrinkIcon } from '@hugeicons/core-free-icons'
import { formatMinutes } from '@/lib/format'
import { cn } from '@/lib/utils'
import { NEW_ITEM_WARN_MIN, READY_ITEM_WARN_MIN, type BarQueueSummary } from '../utils'
import { CardSkeleton, DashboardCard, EmptyNote } from './DashboardCard'

export function BarQueueCard({ summary, loading }: { summary: BarQueueSummary; loading: boolean }) {
  const total = summary.newCount + summary.inProgressCount + summary.readyCount

  return (
    <DashboardCard title="Pult-sor" icon={DrinkIcon}>
      {loading ? (
        <CardSkeleton />
      ) : total === 0 ? (
        <EmptyNote>A pult üres — nincs várakozó tétel</EmptyNote>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <QueueCount label="Új" value={summary.newCount} />
            <QueueCount label="Készül" value={summary.inProgressCount} />
            <QueueCount label="Kész" value={summary.readyCount} />
          </div>
          <div className="space-y-2 text-sm">
            {summary.oldestNewMin != null && (
              <WaitRow
                label="Legrégebbi új tétel vár"
                minutes={summary.oldestNewMin}
                warn={summary.oldestNewMin >= NEW_ITEM_WARN_MIN}
              />
            )}
            {summary.oldestReadyMin != null && (
              <WaitRow
                label="Kész tétel kiszolgálásra vár"
                minutes={summary.oldestReadyMin}
                warn={summary.oldestReadyMin >= READY_ITEM_WARN_MIN}
              />
            )}
          </div>
        </>
      )}
    </DashboardCard>
  )
}

function QueueCount({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-muted/50 px-3 py-2.5 text-center">
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  )
}

function WaitRow({ label, minutes, warn }: { label: string; minutes: number; warn: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          'rounded-md px-2 py-0.5 font-medium tabular-nums',
          warn ? 'bg-warning/15 text-warning-foreground' : 'text-foreground',
        )}
      >
        {formatMinutes(minutes)}
      </span>
    </div>
  )
}
