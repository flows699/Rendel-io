import { collection, doc } from 'firebase/firestore'
import { useEffect } from 'react'
import { toast } from 'sonner'
import { useForm, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useActiveOrder } from '@/features/orders'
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
import { TableStatusSchema } from '@shared/types/firestore'
import type { Table } from '@shared/types/firestore'
import { createTable, deleteTable, updateTable, updateTableFreeingOrder } from '../api'
import { useTables } from '../hooks/useTables'
import { isTableNumberTaken, nextTableNumber } from '../utils'
import { CANVAS_H, CANVAS_W } from './FloorPlan'

const DEFAULT_SIZE = 90

const STATUS_LABELS: Record<Table['status'], string> = {
  free: 'Szabad',
  occupied: 'Foglalt',
  reserved: 'Előfoglalt',
}

const schema = z.object({
  number: z.coerce.number({ error: 'Érvényes számot adj meg' }).int().positive('Pozitív egész szám kell'),
  capacity: z.coerce.number({ error: 'Érvényes számot adj meg' }).int().positive('Legalább 1 fő'),
  shape: z.enum(['rect', 'circle']),
  status: TableStatusSchema,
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

  // Live check: is there an open order for this table right now?
  // Called unconditionally (hook rules) but only rendered when isEdit.
  const { order: openOrder } = useActiveOrder(table?.id ?? '')
  const hasOpenOrder = openOrder !== null

  // All existing tables — used to auto-assign the next number for a new table
  // and to validate uniqueness when editing.
  const { tables, loading: tablesLoading } = useTables()

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      // For new tables we start with 1 as a placeholder; the effect below
      // overwrites it once the tables list has loaded.
      number: table?.number ?? 1,
      capacity: table?.capacity ?? 2,
      shape: table?.shape ?? 'rect',
      status: table?.status ?? 'free',
    },
  })

  // Once the live table list arrives, set the number field to max+1.
  // This runs only for new tables (isEdit = false) and only once
  // (tablesLoading flips false exactly once per dialog lifetime).
  useEffect(() => {
    if (!isEdit && !tablesLoading) {
      form.setValue('number', nextTableNumber(tables))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, tablesLoading])

  async function onSubmit(values: FormValues) {
    // Guard: block save if the chosen number is already owned by a different table.
    // For new tables this should never trigger (field is read-only), but acts as
    // a safety net against a race where two admins create tables simultaneously.
    if (isTableNumberTaken(tables, values.number, table?.id)) {
      form.setError('number', { message: 'Ez az asztalszám már foglalt' })
      return
    }

    const draft = {
      ...values,
      // Keep reservation data only when staying reserved; clear it otherwise
      // so a manually freed table doesn't carry stale reservation metadata.
      reservation: values.status === 'reserved' ? (table?.reservation ?? null) : null,
    }

    // When freeing a table that has an open order, close the order atomically
    // so it doesn't become orphaned. Otherwise a plain save is enough. Only
    // the edited fields are written: the floor-plan geometry belongs to the
    // drag handler, and this dialog's copy of it may already be stale.
    try {
      if (table) {
        if (values.status === 'free' && openOrder) {
          await updateTableFreeingOrder(table.id, draft, openOrder.id)
        } else {
          await updateTable(table.id, draft)
        }
      } else {
        await createTable(doc(collection(db, 'tables')).id, draft, {
          // Centre a new table on the canvas; from here on the floor plan owns it.
          x: Math.round((CANVAS_W - DEFAULT_SIZE) / 2),
          y: Math.round((CANVAS_H - DEFAULT_SIZE) / 2),
          width: DEFAULT_SIZE,
          height: DEFAULT_SIZE,
        })
      }
      onClose()
    } catch {
      toast.error('Hiba az asztal mentésekor')
    }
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
                    {isEdit ? (
                      // Editing: keep the field editable; uniqueness is enforced on submit.
                      <Input type="number" min={1} {...field} />
                    ) : (
                      // New table: number is auto-assigned; field is read-only to prevent
                      // duplicates. Show a placeholder until the table list has loaded.
                      <Input
                        type="number"
                        readOnly
                        disabled={tablesLoading}
                        placeholder={tablesLoading ? '…' : undefined}
                        {...field}
                      />
                    )}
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

            {/* Status override — only for existing tables; new tables always start free.
                Each option is guarded so the admin cannot introduce a new inconsistency:
                - Szabad is disabled while an open order exists (would orphan it)
                - Foglalt is disabled without an open order (table can't be occupied alone)
                - Előfoglalt is only selectable when already reserved (reservation details
                  must be set/cleared via the dedicated reservation dialog) */}
            {isEdit && (
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Státusz</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="free">
                          {STATUS_LABELS.free}
                        </SelectItem>
                        <SelectItem
                          value="occupied"
                          disabled={!hasOpenOrder}
                          title={!hasOpenOrder ? 'Csak nyitott rendeléssel állítható foglaltra' : undefined}
                        >
                          {STATUS_LABELS.occupied}
                        </SelectItem>
                        <SelectItem
                          value="reserved"
                          disabled={table?.status !== 'reserved'}
                          title={table?.status !== 'reserved' ? 'Foglalást a "Lefoglalás" menüből lehet felvenni' : undefined}
                        >
                          {STATUS_LABELS.reserved}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {table?.status === 'reserved' && field.value !== 'reserved' && (
                      <p className="text-xs text-muted-foreground">
                        A foglalás adatai törlődnek. Új foglaláshoz használd a "Lefoglalás" menüt.
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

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
                <Button type="submit" disabled={form.formState.isSubmitting || (!isEdit && tablesLoading)}>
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
