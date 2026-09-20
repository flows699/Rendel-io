import { KanbanBoard } from '@/features/bar'

/**
 * Admin view of the bartender Kanban board.
 * Lets admins move items through New → In Progress → Ready and trigger stock
 * deduction via completeOrderItem — useful during development and for ops oversight.
 */
export function BarPage() {
  return (
    // KanbanBoard uses h-full internally; give it a bounded container relative
    // to the AdminArea main panel (which has no fixed height of its own).
    <div className="min-h-[70vh] md:h-[calc(100vh-4rem)]">
      <KanbanBoard />
    </div>
  )
}
