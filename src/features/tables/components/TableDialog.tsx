import { doc } from 'firebase/firestore'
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
import type { Table } from '@shared/types/firestore'
import { deleteTable, saveTable } from '../api'
import { CANVAS_H, CANVAS_W } from './FloorPlan'

const DEFAULT_SIZE = 90

const schema = z.object({
  number: z.coerce.number({ error: 'Érvényes számot adj meg' }).int().positive('Pozitív egész szám kell'),
  capacity: z.coerce.number({ error: 'Érvényes számot adj meg' }).int().positive('Legalább 1 fő'),
  shape: z.enum(['rect', 'circle']),
})

type FormValues = z.infer<typeof schema>

interface Props {
  /** undefined = new table, Table = edit existing */
  table?: Table
  onClose: () => void
}

export function TableDialog({ table, onClose }: Props) {
  const isEdit = table !== undefined
  const isOccupied = table?.status === 'occupied'

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      number: table?.number ?? 1,
      capacity: table?.capacity ?? 2,
      shape: table?.shape ?? 'rect',
    },
  })

  async function onSubmit(values: FormValues) {
    const id = table?.id ?? doc(db, 'tables').id
    await saveTable({
      id,
      status: table?.status ?? 'free',
      reservation: table?.reservation ?? null,
      // keep existing geometry or centre new table on canvas
      x: table?.x ?? Math.round((CANVAS_W - DEFAULT_SIZE) / 2),
      y: table?.y ?? Math.round((CANVAS_H - DEFAULT_SIZE) / 2),
      width: table?.width ?? DEFAULT_SIZE,
      height: table?.height ?? DEFAULT_SIZE,
      ...values,
    })
    onClose()
  }

  async function handleDelete() {
    if (!table) return
    await deleteTable(table.id)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Asztal szerkesztése (${table.number})` : 'Új asztal'}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="number"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Asztalszám</FormLabel>
                  <FormControl>
                    <Input type="number" min={1} placeholder="pl. 5" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="capacity"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Férőhely (fő)</FormLabel>
                  <FormControl>
                    <Input type="number" min={1} placeholder="pl. 4" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="shape"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Alakzat</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Válassz alakzatot" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="rect">Téglalap</SelectItem>
                      <SelectItem value="circle">Kör</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex justify-between gap-2 pt-2">
              {isEdit && (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isOccupied}
                  title={isOccupied ? 'Foglalt asztalt nem lehet törölni' : undefined}
                  onClick={handleDelete}
                >
                  Törlés
                </Button>
              )}
              <div className="ml-auto flex gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Mégse
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? 'Mentés…' : 'Mentés'}
                </Button>
              </div>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
