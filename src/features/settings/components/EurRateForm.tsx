import { useEffect } from 'react'
import { toast } from 'sonner'
import { useForm, useWatch, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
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
import { formatEur, formatHuf } from '@/lib/format'
import { hufToEurCents } from '@shared/lib/currency'
import { saveEurRate } from '../api'
import { useSettings } from '../hooks/useSettings'

const schema = z.object({
  eurRateHuf: z.coerce
    .number({ error: 'Érvényes számot adj meg' })
    .int('Egész forintérték kell')
    .positive('Az árfolyamnak pozitívnak kell lennie'),
})

type FormValues = z.infer<typeof schema>

/** Sample amount shown so the admin sees what the rate does before saving. */
const PREVIEW_HUF = 10_000

export function EurRateForm() {
  const { settings, loading } = useSettings()
  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: { eurRateHuf: 400 },
  })

  // The doc arrives after the first render (onSnapshot) — seed the field once
  // it does, unless the admin has already started typing.
  const { reset, formState } = form
  useEffect(() => {
    if (settings != null && !formState.isDirty) {
      reset({ eurRateHuf: settings.eurRateHuf })
    }
  }, [settings, formState.isDirty, reset])

  // useWatch (not form.watch) — the lint rule rejects the non-memoizable
  // watch() function returned by useForm.
  const currentRate = useWatch({ control: form.control, name: 'eurRateHuf' })
  const previewCents =
    Number.isFinite(Number(currentRate)) && Number(currentRate) > 0
      ? hufToEurCents(PREVIEW_HUF, Number(currentRate))
      : null

  async function onSubmit(values: FormValues) {
    try {
      await saveEurRate(values.eurRateHuf)
      form.reset(values)
      toast.success('Árfolyam mentve')
    } catch {
      toast.error('Hiba az árfolyam mentésekor')
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-md space-y-4">
        <FormField
          control={form.control}
          name="eurRateHuf"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Euró árfolyam (Ft / 1 €)</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  className="h-11"
                  disabled={loading}
                  placeholder="pl. 400"
                  {...field}
                />
              </FormControl>
              <FormDescription>
                Ezen az árfolyamon fogadható el euró a számlák kifizetésekor. A számlák
                összege forintban marad; a fizetés pillanatában érvényes árfolyam rákerül
                a számlára, így egy későbbi módosítás nem írja át a régi fizetéseket.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {previewCents != null && (
          <p className="text-sm text-muted-foreground">
            Példa: {formatHuf(PREVIEW_HUF)} ={' '}
            <span className="font-medium text-foreground tabular-nums">
              {formatEur(previewCents)}
            </span>
          </p>
        )}

        <Button type="submit" className="h-11" disabled={loading || form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Mentés…' : 'Mentés'}
        </Button>
      </form>
    </Form>
  )
}
