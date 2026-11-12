import { Timestamp } from 'firebase/firestore'
import { useForm, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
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
import type { Reservation, Table } from '@shared/types/firestore'
import { freeTable, reserveTable } from '../api'

const schema = z.object({
  guestName: z.string().min(1, 'Vendég neve kötelező').max(100),
  time: z.string().min(1, 'Időpont megadása kötelező'),
  phone: z.string().optional(),
})

type FormValues = z.infer<typeof schema>

function toLocalDatetimeValue(ts: { seconds: number }): string {
  const d = new Date(ts.seconds * 1000)
  // format: YYYY-MM-DDThh:mm (local time, which is what datetime-local expects)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

interface Props {
  table: Table
  onClose: () => void
}

export function ReservationDialog({ table, onClose }: Props) {
  const hasReservation = table.reservation != null

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      guestName: table.reservation?.guestName ?? '',
      time: table.reservation?.time
        ? toLocalDatetimeValue(table.reservation.time)
        : '',
      phone: table.reservation?.phone ?? '',
    },
  })

  async function onSubmit(values: FormValues) {
    const reservation: Reservation = {
      guestName: values.guestName,
      time: Timestamp.fromDate(new Date(values.time)),
      // phone is optional — omit key entirely when empty to avoid Firestore "undefined" error
      ...(values.phone ? { phone: values.phone } : {}),
    }
    try {
      await reserveTable(table.id, reservation)
      onClose()
    } catch (err) {
      console.error('reserveTable failed', err)
      toast.error('Hiba a foglalás mentésekor')
    }
  }

  async function handleClear() {
    try {
      await freeTable(table.id)
      onClose()
    } catch (err) {
      console.error('freeTable failed', err)
      toast.error('Hiba a foglalás törlésekor')
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {hasReservation
              ? `Foglalás (${table.number}. asztal)`
              : `Asztal lefoglalása (${table.number}.)`}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="guestName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Vendég neve</FormLabel>
                  <FormControl>
                    <Input placeholder="pl. Kovács Péter" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="time"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Érkezési időpont</FormLabel>
                  <FormControl>
                    <Input type="datetime-local" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Telefonszám (opcionális)</FormLabel>
                  <FormControl>
                    <Input type="tel" placeholder="pl. +36 30 123 4567" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex justify-between gap-2 pt-2">
              {hasReservation && (
                <Button type="button" variant="destructive" onClick={handleClear}>
                  Foglalás törlése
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
