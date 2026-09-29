import { toast } from 'sonner'
import { useForm, useWatch, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { MAX_STOCK_ADJUSTMENT, type AdminAdjustReason } from '@shared/lib/stock'
import type { Ingredient } from '@shared/types/firestore'
import { adjustStockFn } from '../api'

// Only the three an admin may write. 'sale' and 'reversal' belong to
// completeOrderItem and reverseOrderItem — see shared/lib/stock.ts.
const REASON_LABELS: Record<AdminAdjustReason, string> = {
  refill: 'Feltöltés',
  correction: 'Korrekció',
  waste: 'Selejt',
}

const UNIT_LABELS: Record<Ingredient['baseUnit'], string> = {
  ml: 'ml',
  g: 'g',
  piece: 'db',
}

const schema = z.object({
  reason: z.enum(['refill', 'correction', 'waste']),
  amount: z.coerce
    .number({ error: 'Érvényes számot adj meg' })
    .int('Csak egész szám')
    .positive('Nullánál nagyobb legyen')
    .max(MAX_STOCK_ADJUSTMENT, 'Túl nagy mennyiség'),
  note: z.string().max(200, 'Legfeljebb 200 karakter').optional(),
})

type FormValues = z.infer<typeof schema>

interface Props {
  ingredient: Ingredient
  onClose: () => void
}

/**
 * The manual stock write. The form takes an unsigned amount and a reason, and
 * derives the sign from the reason — asking a user to type a minus sign for a
 * write-off is how you get a refill of −500.
 */
export function StockAdjustDialog({ ingredient, onClose }: Props) {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: { reason: 'refill', amount: 0, note: '' },
  })

  // useWatch, not form.watch: the latter returns a fresh function each render,
  // which the React Compiler refuses to memoize.
  const reason = useWatch({ control: form.control, name: 'reason' })
  const amount = useWatch({ control: form.control, name: 'amount' })
  const unit = UNIT_LABELS[ingredient.baseUnit]
  const sign = reason === 'refill' ? 1 : -1
  const preview = Number.isFinite(amount) ? ingredient.currentAmount + sign * (amount || 0) : null

  async function onSubmit(values: FormValues) {
    // 'correction' also removes: a stocktake that finds less than the books say
    // is the common case, and adding back is a refill.
    const delta = values.reason === 'refill' ? values.amount : -values.amount
    try {
      const res = await adjustStockFn({
        ingredientId: ingredient.id,
        delta,
        reason: values.reason,
        ...(values.note ? { note: values.note } : {}),
      })
      toast.success(`${ingredient.name}: ${res.data.balanceAfter} ${unit}`)
      onClose()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ismeretlen hiba'
      toast.error(`A készlet módosítása nem sikerült: ${message}`)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Készlet módosítása — {ingredient.name}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Indok</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {(Object.entries(REASON_LABELS) as [AdminAdjustReason, string][]).map(
                        ([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    {reason === 'refill'
                      ? 'Hozzáadás a készlethez.'
                      : 'Levonás a készletből.'}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Mennyiség ({unit})</FormLabel>
                  <FormControl>
                    <Input type="number" min={1} step={1} className="tabular-nums" {...field} />
                  </FormControl>
                  <FormDescription>
                    Jelenlegi: {ingredient.currentAmount} {unit}
                    {preview !== null && preview !== ingredient.currentAmount
                      ? ` → ${preview} ${unit}`
                      : ''}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="note"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Megjegyzés</FormLabel>
                  <FormControl>
                    <Input placeholder="pl. leltár-eltérés" {...field} />
                  </FormControl>
                  <FormDescription>
                    A főkönyvbe kerül — korrekciónál és selejtnél érdemes kitölteni.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Mégse
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Mentés...' : 'Mentés'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
