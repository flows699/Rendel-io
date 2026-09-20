import { Badge } from '@/components/ui/badge'
import { TABLE_STATUS_COLORS, TABLE_STATUS_LABELS } from './status-colors'
import { cn } from '@/lib/utils'
import type { OrderItem, Table } from '@shared/types/firestore'

/**
 * Single source of truth for status colors and Hungarian labels.
 * docs/UI_DESIGN.md requires these never be hand-coded per feature.
 */

const ORDER_ITEM_LABELS: Record<OrderItem['status'], string> = {
  new: 'Új',
  in_progress: 'Készül…',
  ready: 'Kész ✓',
  served: 'Kihozva',
  cancelled: 'Lemondva',
}

const ORDER_ITEM_CLASSES: Record<OrderItem['status'], string> = {
  new: '',
  in_progress: 'bg-yellow-500 text-white hover:bg-yellow-500',
  // Pulses so a finished drink is noticeable without the waiter watching the screen
  ready: 'animate-pulse bg-green-500 text-white hover:bg-green-500',
  served: '',
  cancelled: '',
}

const ORDER_ITEM_VARIANTS: Record<OrderItem['status'], 'default' | 'outline' | 'secondary'> = {
  new: 'outline',
  in_progress: 'default',
  ready: 'default',
  served: 'secondary',
  cancelled: 'outline',
}

type Props =
  | { kind: 'orderItem'; status: OrderItem['status']; className?: string }
  | { kind: 'table'; status: Table['status']; className?: string }
  | { kind: 'bill'; paid: boolean; className?: string }

export function StatusBadge(props: Props) {
  if (props.kind === 'orderItem') {
    return (
      <Badge
        variant={ORDER_ITEM_VARIANTS[props.status]}
        className={cn('text-xs', ORDER_ITEM_CLASSES[props.status], props.className)}
      >
        {ORDER_ITEM_LABELS[props.status]}
      </Badge>
    )
  }

  if (props.kind === 'table') {
    return (
      <Badge variant="outline" className={cn('text-xs', TABLE_STATUS_COLORS[props.status], props.className)}>
        {TABLE_STATUS_LABELS[props.status]}
      </Badge>
    )
  }

  return (
    <Badge
      variant="outline"
      className={cn(
        props.paid
          ? 'border-success/50 bg-success/10 text-success'
          : 'border-warning/50 bg-warning/15 text-warning-foreground',
        props.className,
      )}
    >
      {props.paid ? 'Fizetett' : 'Nyitott'}
    </Badge>
  )
}

/**
 * Green counter shown on a table when finished items are waiting to be served.
 * Pulses for the same reason the 'ready' item badge does.
 */
export function ReadyCountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null
  return (
    <span
      className={cn(
        'flex h-5 min-w-5 animate-pulse items-center justify-center rounded-full bg-success px-1.5 text-[10px] font-bold text-white shadow',
        className,
      )}
    >
      {count}
    </span>
  )
}
