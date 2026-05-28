import { useIngredients } from '@/features/ingredients'
import { useTables } from '@/features/tables'

const UNIT_LABELS = { ml: 'ml', g: 'g', piece: 'db' } as const

export function DashboardPage() {
  const { tables, loading: tablesLoading } = useTables()
  const { ingredients, loading: ingredientsLoading } = useIngredients()

  const occupiedCount = tables.filter((t) => t.status === 'occupied').length
  const lowStockIngredients = ingredients.filter(
    (ing) => ing.currentAmount < ing.lowStockThreshold,
  )

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Áttekintés</h1>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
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
      </div>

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
  highlight,
  danger,
}: {
  label: string
  value: string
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
    </div>
  )
}
