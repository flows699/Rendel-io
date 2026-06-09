import { useState } from 'react'
import { LogoutButton } from '@/features/auth'
import { KanbanBoard } from '@/features/bar'
import { FloorPlan, useReadyItemsByTable } from '@/features/tables'

type Tab = 'kanban' | 'floorplan'

export function BarArea() {
  const [tab, setTab] = useState<Tab>('kanban')
  const readyCounts = useReadyItemsByTable()

  return (
    <div className="flex h-screen flex-col">
      <header className="flex shrink-0 items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setTab('kanban')}
            aria-label="Kanban nézet"
            className="text-lg font-semibold text-primary hover:opacity-80 transition-opacity cursor-pointer"
          >
            Rendel.io — Bár
          </button>
          <nav className="flex gap-1">
            <button
              type="button"
              onClick={() => setTab('kanban')}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                tab === 'kanban'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              }`}
            >
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setTab('floorplan')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                tab === 'floorplan'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              }`}
            >
              Alaprajz
              {/* Show total ready count as a hint on the tab */}
              {Object.values(readyCounts).reduce((s, n) => s + n, 0) > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-success px-1 text-[10px] font-bold text-white">
                  {Object.values(readyCounts).reduce((s, n) => s + n, 0)}
                </span>
              )}
            </button>
          </nav>
        </div>
        <LogoutButton />
      </header>
      <main className="min-h-0 flex-1 overflow-auto">
        {tab === 'kanban' ? (
          <KanbanBoard />
        ) : (
          <div className="p-6 space-y-3">
            <p className="text-sm text-muted-foreground">
              A zöld badge mutatja, hány kész tétel vár kiszolgálásra az adott asztalnál.
            </p>
            <FloorPlan readyCounts={readyCounts} />
          </div>
        )}
      </main>
    </div>
  )
}
