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
import { ProductCategorySchema, type Product } from '@shared/types/firestore'
import { saveProduct } from '../api'

const schema = z.object({
  name: z.string().min(1, 'Név megadása kötelező').max(100),
  category: ProductCategorySchema,
  priceHuf: z.coerce
    .number({ error: 'Érvényes egész számot adj meg' })
    .int('Csak egész szám lehet')
    .positive('Az ár pozitív kell legyen'),
})

type FormValues = z.infer<typeof schema>

const CATEGORY_LABELS: Record<z.infer<typeof ProductCategorySchema>, string> = {
  cocktail: 'Koktél',
  beer: 'Sör',
  wine: 'Bor',
  spirit: 'Tömény',
  soft: 'Üdítő',
  coffee: 'Kávé',
  other: 'Egyéb',
}

interface Props {
  product?: Product
  onClose: () => void
}

export function ProductDialog({ product, onClose }: Props) {
  const isEdit = product !== undefined
  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      name: product?.name ?? '',
      category: product?.category ?? 'cocktail',
      priceHuf: product?.priceHuf ?? 0,
    },
  })

  async function onSubmit(values: FormValues) {
    const id = product?.id ?? doc(collection(db, 'products')).id
    try {
      await saveProduct({ id, active: true, ...values })
      onClose()
    } catch {
      toast.error('Hiba a termék mentésekor')
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Termék szerkesztése' : 'Új termék'}</DialogTitle>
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
                    <Input placeholder="pl. Mojito" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Kategória</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Válassz kategóriát" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {(Object.entries(CATEGORY_LABELS) as [z.infer<typeof ProductCategorySchema>, string][]).map(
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
              name="priceHuf"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Ár (Ft)</FormLabel>
                  <FormControl>
                    <Input type="number" min={1} placeholder="pl. 1800" {...field} />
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
