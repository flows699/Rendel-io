import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { ErrorState } from '@/components/shared/ErrorState'
import {
  completeOrderItemFn,
  moveItemToInProgress,
  moveItemToNew,
  reverseOrderItemFn,
} from '../api'
import { useBarItems, type BarItem } from '../hooks/useBarItems'
import { groupByTable } from '../utils'
import { KanbanColumn } from './KanbanColumn'
import { OrderItemCard } from './OrderItemCard'

/** Renders one column's items grouped by table, oldest table first. */
function TableGroups({
  items,
  onMoveToInProgress,
  onMoveBack,
  onComplete,
  onReverse,
}: {
  items: BarItem[]
  onMoveToInProgress?: (item: BarItem) => void
  onMoveBack?: (item: BarItem) => void
  onComplete?: (item: BarItem) => Promise<void>
  onReverse?: (item: BarItem, target: 'new' | 'cancelled') => void
}) {
  return (
    <>
      {groupByTable(items).map((group) => (
        <div key={group.tableNumber} className="flex flex-col gap-2">
          <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {group.tableNumber}. asztal
          </p>
          {group.items.map((item) => (
            <OrderItemCard
              key={`${item.orderId}-${item.id}`}
              item={item}
              onMoveToInProgress={onMoveToInProgress}
              onMoveBack={onMoveBack}
              onComplete={onComplete}
              onReverse={onReverse}
            />
          ))}
        </div>
      ))}
    </>
  )
}

export function KanbanBoard() {
  const {
    newItems,
    inProgressItems,
    readyItems,
    loading,
    error,
    setItemStatusOptimistic,
    clearItemStatusOptimistic,
  } = useBarItems()

  const [reversing, setReversing] = useState<{ item: BarItem; target: 'new' | 'cancelled' } | null>(
    null,
  )
  const [reverseStock, setReverseStock] = useState<'restock' | 'waste'>('restock')

  async function handleMoveToInProgress(item: BarItem) {
    setItemStatusOptimistic(item.orderId, item.id, 'in_progress')
    try {
      await moveItemToInProgress(item.orderId, item.id)
    } catch {
      clearItemStatusOptimistic(item.orderId, item.id)
      toast.error('Nem sikerült folyamatba tenni a tételt')
    }
  }

  async function handleMoveBack(item: BarItem) {
    setItemStatusOptimistic(item.orderId, item.id, 'new')
    try {
      await moveItemToNew(item.orderId, item.id)
    } catch {
      clearItemStatusOptimistic(item.orderId, item.id)
      toast.error('Nem sikerült visszatenni a tételt az újak közé')
    }
  }

  async function handleComplete(item: BarItem) {
    // Move the card immediately so the bartender gets instant feedback.
    // The Cloud Function runs in the background; on error we revert.
    setItemStatusOptimistic(item.orderId, item.id, 'ready')
    try {
      await completeOrderItemFn({ orderId: item.orderId, itemId: item.id })
      toast.success(`${item.productNameSnapshot} elkészült`)
      // On success the onSnapshot will bring 'ready' from the server and the
      // reconcile effect in useBarItems will clear the optimistic entry.
    } catch (err) {
      clearItemStatusOptimistic(item.orderId, item.id)
      const details = (err as { details?: { ingredientNames?: string[] } })
        .details
      if (details?.ingredientNames?.length) {
        toast.error(
          `Nincs elég alapanyag: ${details.ingredientNames.join(', ')}. Kérj feltöltést az admintól.`,
        )
      } else {
        toast.error('Hiba történt a rendelés feldolgozásakor')
      }
    }
  }

  async function handleReverse(
    item: BarItem,
    target: 'new' | 'cancelled',
    stock: 'restock' | 'waste',
  ) {
    // No optimistic status here, deliberately: useBarItems only subscribes to
    // new / in_progress / ready, so a 'cancelled' item leaves the result set
    // entirely and the reconcile effect would never clear the overlay.
    try {
      await reverseOrderItemFn({ orderId: item.orderId, itemId: item.id, target, stock })
      toast.success(
        `${item.productNameSnapshot} ${target === 'new' ? 'visszakerült a sorba' : 'törölve'}, ${
          stock === 'restock' ? 'a készlet visszaírva' : 'selejtként naplózva'
        }`,
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ismeretlen hiba'
      toast.error(`A visszavezetés nem sikerült: ${message}`)
    }
  }

  if (error) {
    return (
      <div className="p-4">
        <ErrorState message="A rendelések nem tölthetők be." error={error} />
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        Betöltés…
      </div>
    )
  }

  return (
    <div className="grid min-h-[70vh] grid-cols-1 gap-4 p-4 md:h-full md:grid-cols-3">
      <KanbanColumn title="Új" count={newItems.length} accentClass="text-info">
        <TableGroups items={newItems} onMoveToInProgress={handleMoveToInProgress} />
      </KanbanColumn>

      <KanbanColumn
        title="Folyamatban"
        count={inProgressItems.length}
        accentClass="text-warning"
      >
        <TableGroups
          items={inProgressItems}
          onMoveBack={handleMoveBack}
          onComplete={handleComplete}
        />
      </KanbanColumn>

      <KanbanColumn
        title="Kész"
        count={readyItems.length}
        accentClass="text-success"
      >
        <TableGroups
          items={readyItems}
          onReverse={(item, target) => {
            setReverseStock('restock')
            setReversing({ item, target })
          }}
        />
      </KanbanColumn>

      <ConfirmDialog
        open={reversing !== null}
        onOpenChange={(open) => { if (!open) setReversing(null) }}
        title={reversing?.target === 'new' ? 'Újrakészítés' : 'Tétel törlése'}
        description={
          reversing?.target === 'new'
            ? `A(z) "${reversing?.item.productNameSnapshot ?? ''}" visszakerül az Új oszlopba, az újrakészítés ismét levon.`
            : `A(z) "${reversing?.item.productNameSnapshot ?? ''}" törlődik, sosem lesz kiszámlázva.`
        }
        confirmLabel={reversing?.target === 'new' ? 'Újrakészítés' : 'Törlés'}
        onConfirm={async () => {
          if (reversing) await handleReverse(reversing.item, reversing.target, reverseStock)
        }}
      >
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm font-medium">Mi történt az elkészült itallal?</legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              type="radio"
              name="reverse-stock"
              className="size-4 accent-primary"
              checked={reverseStock === 'restock'}
              onChange={() => setReverseStock('restock')}
            />
            <span>
              <strong>Sztornó</strong> – tévesen lett kész, a készlet visszaíródik
            </span>
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              type="radio"
              name="reverse-stock"
              className="size-4 accent-primary"
              checked={reverseStock === 'waste'}
              onChange={() => setReverseStock('waste')}
            />
            <span>
              <strong>Selejt</strong> – elkészült, de kiöntötték vagy elrontották
            </span>
          </label>
        </fieldset>
      </ConfirmDialog>
    </div>
  )
}
