import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Table } from '@shared/types/firestore'
import { TableActionMenu } from './TableActionMenu'

const authState = vi.hoisted(() => ({ role: 'waiter' as 'waiter' | 'admin' }))

vi.mock('@/features/auth', () => ({ useAuth: () => ({ role: authState.role }) }))
vi.mock('@/features/orders', () => ({
  openOrderForTable: vi.fn(),
  useActiveOrder: () => ({ order: null, loading: false }),
  useOrderItems: () => ({ items: [] }),
}))
vi.mock('@/features/tables', () => ({
  ReservationDialog: () => null,
  TableDialog: () => null,
  freeTable: vi.fn(),
}))
vi.mock('@/features/billing', () => ({ BillingDialog: () => null }))

const freeTableDoc: Table = { id: 't1', number: 3, capacity: 4, status: 'free' }

function renderMenu() {
  render(
    <MemoryRouter>
      <TableActionMenu table={freeTableDoc} onClose={() => {}} tablesBasePath="/pincer/tables" />
    </MemoryRouter>,
  )
}

describe('TableActionMenu reservation button', () => {
  beforeEach(() => {
    authState.role = 'waiter'
  })

  // firestore.rules deny waiters writing a reservation, so the button could only fail.
  it('is hidden from a waiter', () => {
    renderMenu()
    expect(screen.queryByRole('button', { name: /Lefoglalás/ })).toBeNull()
  })

  it('is shown to an admin', () => {
    authState.role = 'admin'
    renderMenu()
    expect(screen.getByRole('button', { name: /Lefoglalás/ })).toBeInTheDocument()
  })
})
