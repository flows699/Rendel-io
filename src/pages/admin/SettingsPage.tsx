import { EurRateForm } from '@/features/settings'

export function SettingsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Beállítások</h1>
      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Fizetés
        </h2>
        <div className="rounded-lg border bg-card p-5">
          <EurRateForm />
        </div>
      </section>
    </div>
  )
}
