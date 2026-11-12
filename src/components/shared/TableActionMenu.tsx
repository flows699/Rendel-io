import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { BillingDialog } from '@/features/billing'
import { openOrderForTable, useActiveOrder, useOrderItems } from '@/features/orders'
import { ReservationDialog, TableDialog, freeTable } from '@/features/tables'
import { useAuth } from '@/features/auth'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { TABLE_STATUS_LABELS } from '@/components/shared/status-colors'
import type { Table } from '@shared/types/firestore'

type View = 'menu' | 'reserve' | 'edit' | 'bill'

interface Props {
  table: Table
  onClose: () => void
  /** Base path for the tables page, e.g. '/pincer/tables' or '/admin/tables' */
  tablesBasePath: string
}

/** Loads the active order and serves its items to the BillingDialog. */
function BillView({ table, onClose, tablesBasePath }: Props) {
  const navigate = useNavigate()
  const { order } = useActiveOrder(table.id)
  const { items } = useOrderItems(order?.id ?? null)
  // BillingDialog derives its own unbilled pool via groupUnassignedItems and
  // needs every served item (including already-billed ones) to render each
  // BillCard's item list — filtering !i.billId here left every card empty.
  const servedItems = items.filter((i) => i.status === 'served')

  if (!order) {
    return (
      <div className="space-y-4 py-2">
        <p className="text-sm text-muted-foreground">Nincs nyitott rendelés ennél az asztalnál.</p>
        <Button variant="outline" className="w-full" onClick={onClose}>Bezárás</Button>
      </div>
    )
  }

  return (
    <BillingDialog
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      orderId={order.id}
      tableId={table.id}
      servedItems={servedItems}
      onOrderClosed={() => {
        onClose()
        navigate(tablesBasePath)
      }}
    />
  )
}

export function TableActionMenu({ table, onClose, tablesBasePath }: Props) {
  const navigate = useNavigate()
  const { role } = useAuth()
  const [view, setView] = useState<View>('menu')
  const [loading, setLoading] = useState(false)

  // Always call unconditionally (hook rules); used for the free-table guard below.
  // Reserved tables cannot have orders, so we only block on open orders for occupied tables.
  const { order: activeOrder, loading: orderLoading } = useActiveOrder(table.id)

  async function handleOpenOrder() {
    setLoading(true)
    try {
      // Same call for every table status: openOrderForTable reuses the open
      // order when there is one and creates it otherwise, without seating the
      // table — the first added item does that. The waiter id comes from the
      // caller's token inside the function. See src/features/orders/api.ts.
      const orderId = await openOrderForTable(table.id)
      onClose()
      navigate(`${tablesBasePath}/${table.id}/order/${orderId}`)
    } catch {
      toast.error('Hiba az asztal megnyitásakor')
    } finally {
      setLoading(false)
    }
  }

  async function handleFreeTable() {
    setLoading(true)
    try {
      // freeTable closes the open order atomically when an orderId is given,
      // preventing an orphaned order, and refuses while a bill is unpaid.
      // See src/features/tables/api.ts.
      await freeTable(table.id, activeOrder?.id ?? null)
      onClose()
    } catch (err) {
      if ((err as Error).message === 'UNPAID_BILLS') {
        toast.error('Az asztalon fizetetlen számla van — előbb rendezd a fizetést')
      } else {
        toast.error('Hiba az asztal felszabadításakor')
      }
    } finally {
      setLoading(false)
    }
  }

  // Sub-dialogs replace the menu view entirely
  if (view === 'reserve') {
    return (
      <ReservationDialog
        table={table}
        onClose={onClose}
      />
    )
  }

  if (view === 'edit') {
    return (
      <TableDialog
        table={table}
        onClose={onClose}
      />
    )
  }

  if (view === 'bill') {
    return (
      <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Számla kiállítása — {table.number}. asztal</DialogTitle>
          </DialogHeader>
          <BillView table={table} onClose={onClose} tablesBasePath={tablesBasePath} />
        </DialogContent>
      </Dialog>
    )
  }

  // Default: 'menu' view
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {table.number}. asztal
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              — {TABLE_STATUS_LABELS[table.status]}
            </span>
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-2 py-2">
          {/* Reservation: admin only — firestore.rules let a waiter clear a
              reservation but never write one (DECISIONS.md 2026-09-20), so for
              a waiter this button could only fail. Waiters clear via "Asztal felszabadítása". */}
          {role === 'admin' && table.status !== 'occupied' && (
            <Button
              variant="outline"
              className="h-12 w-full justify-start text-base"
              onClick={() => setView('reserve')}
            >
              {table.status === 'reserved' ? '📋 Foglalás kezelése' : '📋 Lefoglalás'}
            </Button>
          )}

          {/* Open / create order: always */}
          <Button
            className={cn('h-12 w-full justify-start text-base', loading && 'animate-pulse')}
            disabled={loading}
            onClick={handleOpenOrder}
          >
            {loading
              ? table.status === 'occupied' ? '⏳ Rendelés betöltése…' : '⏳ Asztal megnyitása…'
              : table.status === 'occupied' ? '🍽️ Rendelés megnyitása' : '🍽️ Új rendelés'}
          </Button>

          {/* Issue bill: only for occupied tables */}
          {table.status === 'occupied' && (
            <Button
              variant="outline"
              className="h-12 w-full justify-start text-base"
              disabled={loading}
              onClick={() => setView('bill')}
            >
              🧾 Számla kiállítása
            </Button>
          )}

          {/* Free table: only for non-free tables; disabled only while subscription is loading or action is in flight */}
          {table.status !== 'free' && (
            <Button
              variant="outline"
              className="h-12 w-full justify-start text-base"
              disabled={loading || orderLoading}
              onClick={handleFreeTable}
            >
              🟢 Asztal felszabadítása
            </Button>
          )}

          {/* Edit table: admin only — the dialog also deletes tables and edits
              geometry/capacity, which firestore.rules already restricts to admin.
              Hiding it keeps the waiter menu from offering a guaranteed failure. */}
          {role === 'admin' && (
            <Button
              variant="ghost"
              className="h-12 w-full justify-start text-base text-muted-foreground"
              onClick={() => setView('edit')}
            >
              ✏️ Asztal szerkesztése
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
