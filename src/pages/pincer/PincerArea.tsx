import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { LogoutButton } from '@/features/auth'
import { OrderPage } from './OrderPage'
import { TableView } from './TableView'

export function PincerArea() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-14 items-center justify-between border-b bg-card px-6">
        <Link
          to="tables"
          aria-label="Asztalok"
          className="font-semibold text-primary hover:opacity-80 transition-opacity"
        >
          Rendel.io — Pincér
        </Link>
        <LogoutButton />
      </header>
      <Routes>
        <Route index element={<Navigate to="tables" replace />} />
        <Route path="tables" element={<TableView />} />
        <Route path="tables/:tableId/order/:orderId" element={<OrderPage />} />
      </Routes>
    </div>
  )
}
