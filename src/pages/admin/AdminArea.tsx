import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { LogoutButton } from '@/features/auth'
import { cn } from '@/lib/utils'
import { OrderPage } from '@/pages/pincer/OrderPage'
import { BarPage } from './BarPage'
import { BillsPage } from './BillsPage'
import { DashboardPage } from './DashboardPage'
import { IngredientsPage } from './IngredientsPage'
import { ProductsPage } from './ProductsPage'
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
]

export function AdminArea() {
  return (
    <div className="flex min-h-screen bg-muted/30">
      <aside className="sticky top-0 flex h-screen w-60 flex-col gap-1 border-r bg-card p-4 shadow-sm self-start">
        <div className="mb-6 px-3">
          <NavLink
            to="dashboard"
            aria-label="Áttekintés"
            className="block hover:opacity-80 transition-opacity"
          >
            <p className="text-xl font-bold text-primary tracking-tight">Rendel.io</p>
            <p className="text-xs text-muted-foreground mt-0.5">Adminisztráció</p>
          </NavLink>
        </div>
        <nav className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto">
          <LogoutButton />
        </div>
      </aside>
      <main className="flex-1 p-8">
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
        </Routes>
      </main>
    </div>
  )
}
