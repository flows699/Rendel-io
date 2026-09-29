import { Navigate, Route, Routes } from 'react-router-dom'
import {
  DashboardSquare02Icon,
  DrinkIcon,
  Invoice03Icon,
  KanbanIcon,
  PackageIcon,
  Settings02Icon,
  TableRoundIcon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons'
import { SidebarLayout, type NavItem } from '@/components/shared/SidebarLayout'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { OrderPage } from '@/pages/pincer/OrderPage'
import { BarPage } from './BarPage'
import { BillsPage } from './BillsPage'
import { DashboardPage } from './DashboardPage'
import { IngredientsPage } from './IngredientsPage'
import { ProductsPage } from './ProductsPage'
import { SettingsPage } from './SettingsPage'
import { TablesPage } from './TablesPage'
import { UsersPage } from './UsersPage'

const NAV_ITEMS: NavItem[] = [
  { to: 'dashboard', label: 'Áttekintés', icon: DashboardSquare02Icon },
  { to: 'tables', label: 'Asztalok', icon: TableRoundIcon },
  { to: 'bar', label: 'Bár', icon: KanbanIcon },
  { to: 'users', label: 'Felhasználók', icon: UserGroupIcon },
  { to: 'products', label: 'Termékek', icon: DrinkIcon },
  { to: 'ingredients', label: 'Alapanyagok', icon: PackageIcon },
  { to: 'bills', label: 'Számlák', icon: Invoice03Icon },
  { to: 'settings', label: 'Beállítások', icon: Settings02Icon },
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
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </SidebarLayout>
  )
}
