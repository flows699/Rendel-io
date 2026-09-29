import { collection, doc } from 'firebase/firestore'
import { toast } from 'sonner'
import { useForm, type Resolver } from 'react-hook-form'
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
import { db } from '@/lib/firebase/init'
import type { Ingredient } from '@shared/types/firestore'
import { createIngredient, updateIngredient } from '../api'

const schema = z.object({
  name: z.string().min(1, 'Név megadása kötelező').max(100),
  baseUnit: z.enum(['ml', 'g', 'piece']),
  // Integer, like the stock level itself: a fractional threshold would be
  // rejected by the rules with an opaque permission error instead of this message.
  lowStockThreshold: z.coerce
    .number({ error: 'Érvényes számot adj meg' })
    .int('Csak egész szám')
    .nonnegative('Nem lehet negatív'),
})

type FormValues = z.infer<typeof schema>

const BASE_UNIT_LABELS: Record<Ingredient['baseUnit'], string> = {
  ml: 'ml (milliliter)',
  g: 'g (gramm)',
  piece: 'db (darab)',
}

interface Props {
  ingredient?: Ingredient
  onClose: () => void
}

export function IngredientDialog({ ingredient, onClose }: Props) {
  const isEdit = ingredient !== undefined
  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      name: ingredient?.name ?? '',
      baseUnit: ingredient?.baseUnit ?? 'ml',
      lowStockThreshold: ingredient?.lowStockThreshold ?? 0,
    },
  })

  async function onSubmit(values: FormValues) {
    try {
      // Editing patches only the form's own fields; creating is the only path
      // that may set currentAmount, and it sets it to zero. See api.ts.
      if (ingredient) {
        await updateIngredient(ingredient.id, values)
      } else {
        await createIngredient(doc(collection(db, 'ingredients')).id, values)
      }
      onClose()
    } catch {
      toast.error('Hiba az alapanyag mentésekor')
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Alapanyag szerkesztése' : 'Új alapanyag'}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Név</FormLabel>
                  <FormControl>
                    <Input placeholder="pl. Fehér rum" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="baseUnit"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Mértékegység</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Válassz egységet" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {(Object.entries(BASE_UNIT_LABELS) as [Ingredient['baseUnit'], string][]).map(
                        ([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="lowStockThreshold"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Minimális készletszint</FormLabel>
                  <FormControl>
                    <Input type="number" min={0} step={1} placeholder="pl. 500" {...field} />
                  </FormControl>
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
