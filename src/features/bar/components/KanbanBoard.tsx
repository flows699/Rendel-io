import { toast } from 'sonner'
import { completeOrderItemFn, moveItemToInProgress } from '../api'
import { useBarItems, type BarItem } from '../hooks/useBarItems'
import { KanbanColumn } from './KanbanColumn'
import { OrderItemCard } from './OrderItemCard'

export function KanbanBoard() {
  const {
    newItems,
    inProgressItems,
    readyItems,
    loading,
    setItemStatusOptimistic,
    clearItemStatusOptimistic,
  } = useBarItems()

  async function handleMoveToInProgress(item: BarItem) {
    await moveItemToInProgress(item.orderId, item.id)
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
          `Nincs elég alapanyag: ${details.ingredientNames.join(', ')}`,
        )
      } else {
        toast.error('Hiba történt a rendelés feldolgozásakor')
      }
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        Betöltés…
      </div>
    )
  }

  return (
    <div className="grid h-full grid-cols-3 gap-4 p-4">
      <KanbanColumn title="Új" count={newItems.length} accentClass="text-blue-600">
        {newItems.map((item) => (
          <OrderItemCard
            key={`${item.orderId}-${item.id}`}
            item={item}
            onMoveToInProgress={handleMoveToInProgress}
          />
        ))}
      </KanbanColumn>

      <KanbanColumn
        title="Folyamatban"
        count={inProgressItems.length}
        accentClass="text-amber-600"
      >
        {inProgressItems.map((item) => (
          <OrderItemCard
            key={`${item.orderId}-${item.id}`}
            item={item}
            onComplete={handleComplete}
          />
        ))}
      </KanbanColumn>

      <KanbanColumn
        title="Kész"
        count={readyItems.length}
        accentClass="text-green-600"
      >
        {readyItems.map((item) => (
          <OrderItemCard
            key={`${item.orderId}-${item.id}`}
            item={item}
          />
        ))}
      </KanbanColumn>
    </div>
  )
}
