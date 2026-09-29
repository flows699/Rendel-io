import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/shared/PageHeader'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/shared/ErrorState'
import { IngredientDialog, refillIngredient, softDeleteIngredient, useIngredients } from '@/features/ingredients'
import type { Ingredient } from '@shared/types/firestore'

const UNIT_LABELS: Record<Ingredient['baseUnit'], string> = {
  ml: 'ml',
  g: 'g',
  piece: 'db',
}

type StockStatus = 'critical' | 'low' | 'ok'

function getStockStatus(ing: Ingredient): StockStatus {
  if (ing.currentAmount === 0) return 'critical'
  if (ing.currentAmount < ing.lowStockThreshold) return 'low'
  return 'ok'
}

const STATUS_ROW_CLASS: Record<StockStatus, string> = {
  critical: 'bg-destructive/5',
  low: 'bg-warning/5',
  ok: '',
}

const STATUS_AMOUNT_CLASS: Record<StockStatus, string> = {
  critical: 'text-destructive font-semibold',
  low: 'text-warning font-semibold',
  ok: '',
}

export function IngredientsPage() {
  const { ingredients, loading, error } = useIngredients()
  const [dialogIngredient, setDialogIngredient] = useState<Ingredient | null | undefined>(undefined)
  const [refillAmounts, setRefillAmounts] = useState<Record<string, string>>({})
  const [deletingIngredient, setDeletingIngredient] = useState<Ingredient | null>(null)

  function handleRefill(id: string) {
    const raw = refillAmounts[id]
    const amount = Number(raw)
    if (!raw || isNaN(amount) || amount <= 0) return
    void refillIngredient(id, amount)
    setRefillAmounts((prev) => ({ ...prev, [id]: '' }))
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Alapanyagok"
        description="Raktárkészlet — a kész tételek automatikusan levonják."
        actions={<Button onClick={() => setDialogIngredient(null)}>+ Új alapanyag</Button>}
      />

      {error ? (
        <ErrorState message="Az alapanyagok nem tölthetők be." error={error} />
      ) : loading ? (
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
                <th className="px-4 py-3 text-left font-medium">Név</th>
                <th className="px-4 py-3 text-left font-medium">Egység</th>
                <th className="px-4 py-3 text-right font-medium tabular-nums">Készlet</th>
                <th className="px-4 py-3 text-right font-medium tabular-nums">Min. szint</th>
                <th className="px-4 py-3 text-left font-medium">Állapot</th>
                <th className="px-4 py-3 text-right font-medium">Feltöltés</th>
                <th className="px-4 py-3 text-right font-medium">Műveletek</th>
              </tr>
            </thead>
            <tbody>
              {ingredients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">
                    Nincs alapanyag
                  </td>
                </tr>
              ) : (
                ingredients.map((ing) => {
                  const status = getStockStatus(ing)
                  return (
                    <tr key={ing.id} className={`border-b last:border-0 transition-colors hover:bg-muted/40 ${STATUS_ROW_CLASS[status]}`}>
                      <td className="px-4 py-3 font-medium">{ing.name}</td>
                      <td className="px-4 py-3">{UNIT_LABELS[ing.baseUnit]}</td>
                      <td className={`px-4 py-3 text-right tabular-nums ${STATUS_AMOUNT_CLASS[status]}`}>
                        {ing.currentAmount} {UNIT_LABELS[ing.baseUnit]}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {ing.lowStockThreshold} {UNIT_LABELS[ing.baseUnit]}
                      </td>
                      <td className="px-4 py-3">
                        {status === 'critical' && (
                          <Badge variant="destructive">Kifogyott</Badge>
                        )}
                        {status === 'low' && (
                          <Badge variant="outline" className="border-warning/50 bg-warning/15 text-warning-foreground">Alacsony</Badge>
                        )}
                        {status === 'ok' && (
                          <Badge variant="outline" className="border-success/50 bg-success/10 text-success">Megfelelő</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Input
                            type="number"
                            min={1}
                            placeholder="Mennyiség"
                            value={refillAmounts[ing.id] ?? ''}
                            onChange={(e) =>
                              setRefillAmounts((prev) => ({ ...prev, [ing.id]: e.target.value }))
                            }
                            className="w-28 tabular-nums"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleRefill(ing.id)}
                          >
                            Feltölt
                          </Button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDialogIngredient(ing)}
                          >
                            Szerkesztés
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => setDeletingIngredient(ing)}
                          >
                            Törlés
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {dialogIngredient !== undefined && (
        <IngredientDialog
          ingredient={dialogIngredient ?? undefined}
          onClose={() => setDialogIngredient(undefined)}
        />
      )}

      <ConfirmDialog
        open={deletingIngredient !== null}
        onOpenChange={(open) => { if (!open) setDeletingIngredient(null) }}
        title="Alapanyag törlése"
        description={`Biztosan törlöd a(z) "${deletingIngredient?.name ?? ''}" alapanyagot? Az őt használó receptek ettől még hivatkozni fognak rá.`}
        confirmLabel="Törlés"
        onConfirm={async () => { if (deletingIngredient) await softDeleteIngredient(deletingIngredient.id) }}
      />
    </div>
  )
}
