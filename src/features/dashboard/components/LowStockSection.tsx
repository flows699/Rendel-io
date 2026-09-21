import type { Ingredient } from '@shared/types/firestore'

const UNIT_LABELS = { ml: 'ml', g: 'g', piece: 'db' } as const

/** Table of ingredients below their threshold; renders nothing when stock is fine. */
export function LowStockSection({ ingredients }: { ingredients: Ingredient[] }) {
  if (ingredients.length === 0) return null

  return (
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
            {ingredients.map((ing) => (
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
  )
}
