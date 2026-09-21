import { PageHeader } from '@/components/shared/PageHeader'
import { EurRateForm } from '@/features/settings'
import { ThemePicker } from '@/features/theme'

export function SettingsPage() {
  return (
    <div className="space-y-8">
      <PageHeader title="Beállítások" description="A hely működése és a megjelenés." />

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Megjelenés
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ez a beállítás csak erre az eszközre vonatkozik.
          </p>
        </div>
        <div className="rounded-xl border bg-card p-5 shadow-xs">
          <ThemePicker />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Fizetés
        </h2>
        <div className="rounded-xl border bg-card p-5 shadow-xs">
          <EurRateForm />
        </div>
      </section>
    </div>
  )
}
