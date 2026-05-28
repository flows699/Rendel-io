import { Navigate, Route, Routes } from 'react-router-dom'
import { LogoutButton } from '@/features/auth'
import { OrderPage } from './OrderPage'
import { TableView } from './TableView'

export function PincerArea() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-14 items-center justify-between border-b bg-card px-6">
        <p className="font-semibold text-primary">Rendel.io — Pincér</p>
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
