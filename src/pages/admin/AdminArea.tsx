import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { LogoutButton } from '@/features/auth'
import { cn } from '@/lib/utils'
import { DashboardPage } from './DashboardPage'
import { IngredientsPage } from './IngredientsPage'
import { ProductsPage } from './ProductsPage'
import { UsersPage } from './UsersPage'

const NAV_ITEMS = [
  { to: 'dashboard', label: 'Áttekintés' },
  { to: 'users', label: 'Felhasználók' },
  { to: 'products', label: 'Termékek' },
  { to: 'ingredients', label: 'Alapanyagok' },
]

export function AdminArea() {
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-56 flex-col gap-1 border-r bg-card p-4">
        <p className="mb-4 text-lg font-semibold text-primary">Rendel.io</p>
        {NAV_ITEMS.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'rounded-md px-3 py-2 text-sm transition-colors hover:bg-accent',
                isActive ? 'bg-accent font-medium' : 'text-muted-foreground',
              )
            }
          >
            {label}
          </NavLink>
        ))}
        <div className="mt-auto">
          <LogoutButton />
        </div>
      </aside>
      <main className="flex-1 p-8">
        <Routes>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="ingredients" element={<IngredientsPage />} />
        </Routes>
      </main>
    </div>
  )
}
