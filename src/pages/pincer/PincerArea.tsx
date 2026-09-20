import { Navigate, Route, Routes } from 'react-router-dom'
import { SidebarLayout } from '@/components/shared/SidebarLayout'
import { OrderPage } from './OrderPage'
import { TableView } from './TableView'

const NAV_ITEMS = [{ to: 'tables', label: 'Asztalok' }]

export function PincerArea() {
  return (
    <SidebarLayout
      title="Rendel.io"
      subtitle="Pincér"
      homePath="tables"
      navItems={NAV_ITEMS}
    >
      <main className="flex min-h-0 min-w-0 flex-1 flex-col p-4 md:p-6">
        <Routes>
          <Route index element={<Navigate to="tables" replace />} />
          <Route path="tables" element={<TableView />} />
          <Route path="tables/:tableId/order/:orderId" element={<OrderPage />} />
        </Routes>
      </main>
    </SidebarLayout>
  )
}
