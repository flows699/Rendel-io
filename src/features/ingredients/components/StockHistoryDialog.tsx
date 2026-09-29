import { ErrorState } from '@/components/shared/ErrorState'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useUsers } from '@/features/users'
import type { Ingredient, StockMovementReason } from '@shared/types/firestore'
import { useStockMovements } from '../hooks/useStockMovements'

const REASON_LABELS: Record<StockMovementReason, string> = {
  sale: 'Eladás',
  refill: 'Feltöltés',
  correction: 'Korrekció',
  waste: 'Selejt',
  reversal: 'Visszavezetés',
}

const UNIT_LABELS: Record<Ingredient['baseUnit'], string> = {
  ml: 'ml',
  g: 'g',
  piece: 'db',
}

function formatMoment(date: Date | undefined): string {
  if (!date) return '—'
  return date.toLocaleString('hu-HU', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

interface Props {
  ingredient: Ingredient
  onClose: () => void
}

/**
 * The ledger for one ingredient.
 *
 * A dialog rather than an expanding row or a page: the ingredients table is
 * already seven columns wide, so a nested table would need a second responsive
 * reflow for what is a drill-down, and a page would need a route, a nav entry
 * and an ingredient picker — that is the reports screen, which is out of scope.
 */
export function StockHistoryDialog({ ingredient, onClose }: Props) {
  const { movements, loading, error, limit } = useStockMovements(ingredient.id)
  const { data: users } = useUsers()
  const unit = UNIT_LABELS[ingredient.baseUnit]

  // Falls back to the raw uid: a deleted user must not blank out the column.
  function userName(uid: string): string {
    return users.find((u) => u.uid === uid)?.displayName ?? uid
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Készlet előzmény — {ingredient.name}</DialogTitle>
        </DialogHeader>

        {error ? (
          <ErrorState message="Az előzmény nem tölthető be." error={error} />
        ) : loading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : movements.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">Nincs mozgás</p>
        ) : (
          <div className="max-h-[60vh] overflow-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/80 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Időpont</th>
                  <th className="px-3 py-2 text-right font-medium">Mozgás</th>
                  <th className="px-3 py-2 text-left font-medium">Ok</th>
                  <th className="px-3 py-2 text-right font-medium">Egyenleg</th>
                  <th className="px-3 py-2 text-left font-medium">Ki</th>
                  <th className="px-3 py-2 text-left font-medium">Megjegyzés</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id} className="border-t">
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground tabular-nums">
                      {formatMoment(m.createdAt?.toDate())}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-medium tabular-nums ${
                        m.delta < 0 ? 'text-destructive' : 'text-success'
                      }`}
                    >
                      {m.delta > 0 ? '+' : ''}
                      {m.delta} {unit}
                    </td>
                    <td className="px-3 py-2">{REASON_LABELS[m.reason]}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {m.balanceAfter} {unit}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{userName(m.userId)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{m.note ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          A főkönyv a bevezetése óta rögzít; az azelőtti nyitókészletnek nincs mozgása.
          Legfeljebb az utolsó {limit} mozgás látszik.
        </p>
      </DialogContent>
    </Dialog>
  )
}
