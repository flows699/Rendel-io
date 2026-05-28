import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/features/auth'
import { createOrder, useActiveOrder } from '@/features/orders'
import { useTables } from '@/features/tables'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { Table } from '@shared/types/firestore'

function TableCard({ table }: { table: Table }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { order } = useActiveOrder(table.id)

  async function handleClick() {
    try {
      if (table.status === 'free') {
        const orderId = await createOrder(table.id, user!.uid)
        navigate(`/pincer/tables/${table.id}/order/${orderId}`)
      } else if (order) {
        navigate(`/pincer/tables/${table.id}/order/${order.id}`)
      }
    } catch {
      toast.error('Hiba az asztal megnyitásakor')
    }
  }

  return (
    <button
      onClick={handleClick}
      className={cn(
        'flex min-h-[100px] min-w-[100px] flex-col items-center justify-center rounded-xl border-2 p-4 transition-all active:scale-95',
        table.status === 'free'
          ? 'border-green-500 bg-green-50 hover:bg-green-100 dark:bg-green-950/30'
          : 'border-red-400 bg-red-50 hover:bg-red-100 dark:bg-red-950/30',
      )}
    >
      <span className="text-2xl font-bold tabular-nums">{table.number}</span>
      <span className="mt-1 text-xs text-muted-foreground">
        {table.status === 'free' ? 'Szabad' : 'Foglalt'}
      </span>
      <span className="text-xs text-muted-foreground">{table.capacity} fő</span>
    </button>
  )
}

export function TableView() {
  const { tables, loading } = useTables()

  return (
    <div className="flex-1 p-6">
      <h2 className="mb-6 text-xl font-semibold">Asztalok</h2>
      <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-5">
        {loading
          ? Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-[100px] w-full rounded-xl" />
            ))
          : tables.map((table) => (
              <TableCard key={table.id} table={table} />
            ))}
      </div>
    </div>
  )
}
