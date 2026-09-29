import { Navigate, Route, Routes } from 'react-router-dom'
import { FloorPlanIcon, KanbanIcon } from '@hugeicons/core-free-icons'
import { SidebarLayout, type NavItem } from '@/components/shared/SidebarLayout'
import { KanbanBoard } from '@/features/bar'
import { FloorPlan, useReadyItemsByTable } from '@/features/tables'
import { NotFoundPage } from '@/pages/NotFoundPage'

export function BarArea() {
  const readyCounts = useReadyItemsByTable()
  const totalReady = Object.values(readyCounts).reduce((sum, n) => sum + n, 0)

  const navItems: NavItem[] = [
    { to: 'kanban', label: 'Kanban', icon: KanbanIcon },
    { to: 'floorplan', label: 'Alaprajz', icon: FloorPlanIcon, badge: totalReady },
  ]

  return (
    <SidebarLayout
      title="Rendel.io"
      subtitle="Bár"
      homePath="kanban"
      navItems={navItems}
    >
      <main className="flex min-h-0 flex-1 flex-col md:h-screen">
        <Routes>
          <Route index element={<Navigate to="kanban" replace />} />
          <Route path="kanban" element={<KanbanBoard />} />
          <Route
            path="floorplan"
            element={
              <div className="space-y-3 p-4 md:p-6">
                <p className="text-sm text-muted-foreground">
                  A zöld badge mutatja, hány kész tétel vár kiszolgálásra az adott asztalnál.
                </p>
                <FloorPlan readyCounts={readyCounts} />
              </div>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </SidebarLayout>
  )
}
