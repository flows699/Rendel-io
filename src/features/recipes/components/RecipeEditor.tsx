import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useIngredients } from '@/features/ingredients'
import {
  UNITS_FOR_BASE,
  convertFromBaseUnit,
  convertToBaseUnit,
  defaultDisplayUnit,
  type DisplayUnit,
} from '@/lib/units'
import { RecipeSchema, type Product } from '@shared/types/firestore'
import { deleteRecipe, saveRecipe } from '../api'
import { ErrorState } from '@/components/shared/ErrorState'
import { useRecipe } from '../hooks/useRecipe'

type IngredientRow = {
  rowKey: string
  ingredientId: string
  displayAmount: number
  displayUnit: DisplayUnit
}

interface Props {
  product: Product
  onClose: () => void
}

export function RecipeEditor({ product, onClose }: Props) {
  const { recipe, loading, error } = useRecipe(product.id)
  const { ingredients } = useIngredients()
  const [rows, setRows] = useState<IngredientRow[]>([])
  const [initialized, setInitialized] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (loading || initialized || ingredients.length === 0) return
    if (recipe) {
      const ingMap = new Map(ingredients.map((i) => [i.id, i]))
      setRows(
        recipe.ingredients.map((ri, idx) => {
          const ing = ingMap.get(ri.ingredientId)
          const defUnit = ing ? defaultDisplayUnit(ing.baseUnit) : 'ml'
          return {
            rowKey: String(idx),
            ingredientId: ri.ingredientId,
            displayAmount: convertFromBaseUnit(ri.amount, defUnit),
            displayUnit: defUnit,
          }
        }),
      )
    }
    setInitialized(true)
  }, [loading, initialized, recipe, ingredients])

  const ingMap = new Map(ingredients.map((i) => [i.id, i]))

  function addRow() {
    const first = ingredients[0]
    if (!first) return
    setRows((r) => [
      ...r,
      {
        rowKey: String(Date.now()),
        ingredientId: first.id,
        displayAmount: 0,
        displayUnit: defaultDisplayUnit(first.baseUnit),
      },
    ])
  }

  function removeRow(key: string) {
    setRows((r) => r.filter((row) => row.rowKey !== key))
  }

  function updateRow(key: string, patch: Partial<IngredientRow>) {
    setRows((r) => r.map((row) => (row.rowKey === key ? { ...row, ...patch } : row)))
  }

  function handleIngredientChange(key: string, ingredientId: string) {
    const ing = ingMap.get(ingredientId)
    if (!ing) return
    updateRow(key, { ingredientId, displayUnit: defaultDisplayUnit(ing.baseUnit), displayAmount: 0 })
  }

  async function handleSave() {
    const draft = {
      id: product.id,
      productId: product.id,
      ingredients: rows.map((row) => ({
        ingredientId: row.ingredientId,
        amount: convertToBaseUnit(row.displayAmount, row.displayUnit),
      })),
    }
    const parsed = RecipeSchema.safeParse(draft)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      // Path ['ingredients'] is the duplicate check, whose message is ours; a
      // per-row issue carries Zod's English text, so it gets a generic one.
      toast.error(
        issue?.path.length === 1 ? issue.message : 'Minden mennyiség legyen pozitív egész szám',
      )
      return
    }

    setSaving(true)
    try {
      await saveRecipe(draft)
      onClose()
    } catch (err) {
      console.error(err)
      toast.error('Hiba a receptúra mentésekor')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    setSaving(true)
    try {
      await deleteRecipe(product.id)
      onClose()
    } catch (err) {
      console.error(err)
      toast.error('Hiba a receptúra törlésekor')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{product.name} — Receptúra</DialogTitle>
        </DialogHeader>

        {error ? (
          <ErrorState message="A receptúra nem tölthető be." error={error} />
        ) : loading ? (
          <p className="text-sm text-muted-foreground">Betöltés…</p>
        ) : (
          <div className="space-y-3">
            {rows.length === 0 && !loading && (
              <p className="text-sm text-muted-foreground">Nincs alapanyag hozzáadva.</p>
            )}

            {rows.map((row) => {
              const ing = ingMap.get(row.ingredientId)
              const unitOptions = ing ? UNITS_FOR_BASE[ing.baseUnit] : (['ml'] as DisplayUnit[])
              return (
                <div key={row.rowKey} className="flex items-end gap-2">
                  <div className="flex-1 min-w-0">
                    <Label className="text-xs text-muted-foreground mb-1 block">Alapanyag</Label>
                    <Select
                      value={row.ingredientId}
                      onValueChange={(id) => handleIngredientChange(row.rowKey, id)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ingredients.map((i) => (
                          <SelectItem key={i.id} value={i.id}>
                            {i.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="w-24">
                    <Label className="text-xs text-muted-foreground mb-1 block">Mennyiség</Label>
                    <Input
                      type="number"
                      min={0}
                      step="any"
                      className="tabular-nums"
                      value={row.displayAmount}
                      onChange={(e) =>
                        updateRow(row.rowKey, { displayAmount: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="w-20">
                    <Label className="text-xs text-muted-foreground mb-1 block">Egység</Label>
                    <Select
                      value={row.displayUnit}
                      onValueChange={(u) =>
                        updateRow(row.rowKey, { displayUnit: u as DisplayUnit })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {unitOptions.map((u) => (
                          <SelectItem key={u} value={u}>
                            {u}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mb-0 shrink-0"
                    onClick={() => removeRow(row.rowKey)}
                    disabled={saving}
                  >
                    ✕
                  </Button>
                </div>
              )
            })}

            <Button
              variant="outline"
              size="sm"
              onClick={addRow}
              disabled={ingredients.length === 0 || saving}
            >
              + Alapanyag hozzáadása
            </Button>

            <div className="flex items-center justify-between pt-2 border-t">
              {recipe ? (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleDelete}
                  disabled={saving}
                >
                  Recept törlése
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button variant="outline" onClick={onClose} disabled={saving}>
                  Mégse
                </Button>
                <Button onClick={handleSave} disabled={saving}>
                  {saving ? 'Mentés...' : 'Mentés'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
