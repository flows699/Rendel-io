import { RankingIcon } from '@hugeicons/core-free-icons'
import { formatHuf } from '@/lib/format'
import type { TopProduct } from '../utils'
import { CardSkeleton, DashboardCard, EmptyNote } from './DashboardCard'

export function TopProductsCard({ rows, loading }: { rows: TopProduct[]; loading: boolean }) {
  const maxQty = Math.max(...rows.map((r) => r.quantity), 1)

  return (
    <DashboardCard title="Top termékek ma" icon={RankingIcon}>
      {loading ? (
        <CardSkeleton />
      ) : rows.length === 0 ? (
        <EmptyNote>Ma még nem volt rendelés</EmptyNote>
      ) : (
        <ol className="space-y-3">
          {rows.map((p, i) => (
            <li key={p.productId} className="space-y-1.5">
              <div className="flex items-baseline gap-3 text-sm">
                <span className="w-4 shrink-0 text-right font-semibold tabular-nums text-muted-foreground">
                  {i + 1}.
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                <span className="shrink-0 tabular-nums">{p.quantity} db</span>
                <span className="w-24 shrink-0 text-right tabular-nums text-muted-foreground">
                  {formatHuf(p.revenueHuf)}
                </span>
              </div>
              <div className="ml-7 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={i === 0 ? 'h-full rounded-full bg-chart-1' : 'h-full rounded-full bg-chart-3'}
                  style={{ width: `${Math.round((p.quantity / maxQty) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </DashboardCard>
  )
}
