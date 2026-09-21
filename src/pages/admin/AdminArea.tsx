import { Navigate, Route, Routes } from 'react-router-dom'
import { SidebarLayout } from '@/components/shared/SidebarLayout'
import { OrderPage } from '@/pages/pincer/OrderPage'
import { BarPage } from './BarPage'
import { BillsPage } from './BillsPage'
import { DashboardPage } from './DashboardPage'
import { IngredientsPage } from './IngredientsPage'
import { ProductsPage } from './ProductsPage'
import { SettingsPage } from './SettingsPage'
import { TablesPage } from './TablesPage'
import { UsersPage } from './UsersPage'

const NAV_ITEMS = [
  { to: 'dashboard', label: 'Áttekintés' },
  { to: 'tables', label: 'Asztalok' },
  { to: 'bar', label: 'Bár' },
  { to: 'users', label: 'Felhasználók' },
  { to: 'products', label: 'Termékek' },
  { to: 'ingredients', label: 'Alapanyagok' },
  { to: 'bills', label: 'Számlák' },
  { to: 'settings', label: 'Beállítások' },
]

export function AdminArea() {
  return (
    <SidebarLayout
      title="Rendel.io"
      subtitle="Adminisztráció"
      homePath="dashboard"
      navItems={NAV_ITEMS}
    >
      <main className="flex min-w-0 flex-1 flex-col p-4 md:p-8">
        <Routes>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="tables" element={<TablesPage />} />
          <Route path="tables/:tableId/order/:orderId" element={<OrderPage />} />
          <Route path="bar" element={<BarPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="ingredients" element={<IngredientsPage />} />
          <Route path="bills" element={<BillsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </SidebarLayout>
  )
}
