import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { IngredientDialog, refillIngredient, softDeleteIngredient, useIngredients } from '@/features/ingredients'
import type { Ingredient } from '@shared/types/firestore'

const UNIT_LABELS: Record<Ingredient['baseUnit'], string> = {
  ml: 'ml',
  g: 'g',
  piece: 'db',
}

export function IngredientsPage() {
  const { ingredients, loading } = useIngredients()
  const [dialogIngredient, setDialogIngredient] = useState<Ingredient | null | undefined>(undefined)
  const [refillAmounts, setRefillAmounts] = useState<Record<string, string>>({})

  function handleRefill(id: string) {
    const raw = refillAmounts[id]
    const amount = Number(raw)
    if (!raw || isNaN(amount) || amount <= 0) return
    void refillIngredient(id, amount)
    setRefillAmounts((prev) => ({ ...prev, [id]: '' }))
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Alapanyagok</h1>
        <Button onClick={() => setDialogIngredient(null)}>+ Új alapanyag</Button>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : (
        <div className="rounded-md border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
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
                  const isLow = ing.currentAmount < ing.lowStockThreshold
                  return (
                    <tr key={ing.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium">{ing.name}</td>
                      <td className="px-4 py-3">{UNIT_LABELS[ing.baseUnit]}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{ing.currentAmount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{ing.lowStockThreshold}</td>
                      <td className="px-4 py-3">
                        {isLow ? (
                          <Badge variant="destructive">Alacsony</Badge>
                        ) : (
                          <Badge variant="outline">OK</Badge>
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
                            onClick={() => softDeleteIngredient(ing.id)}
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
    </div>
  )
}
