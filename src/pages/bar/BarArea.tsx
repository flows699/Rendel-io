import { LogoutButton } from '@/features/auth'
import { KanbanBoard } from '@/features/bar'

export function BarArea() {
  return (
    <div className="flex h-screen flex-col">
      <header className="flex shrink-0 items-center justify-between border-b px-4 py-3">
        <h1 className="text-lg font-semibold text-primary">Rendel.io — Bár</h1>
        <LogoutButton />
      </header>
      <main className="min-h-0 flex-1">
        <KanbanBoard />
      </main>
    </div>
  )
}
