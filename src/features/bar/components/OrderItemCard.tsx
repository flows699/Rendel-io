import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { BarItem } from '../hooks/useBarItems'

interface Props {
  item: BarItem
  onMoveToInProgress?: (item: BarItem) => void
  onComplete?: (item: BarItem) => Promise<void>
}

export function OrderItemCard({ item, onMoveToInProgress, onComplete }: Props) {
  return (
    <div className="rounded-lg border bg-card p-3 shadow-sm">
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="font-medium leading-tight">{item.productNameSnapshot}</p>
        <Badge variant="outline" className="shrink-0 tabular-nums">
          #{item.tableNumber}
        </Badge>
      </div>
      <p className="mb-3 text-sm text-muted-foreground">
        Mennyiség:{' '}
        <span className="tabular-nums font-medium text-foreground">
          {item.quantity}
        </span>
      </p>
      {onMoveToInProgress && (
        <Button
          size="sm"
          variant="secondary"
          className="h-11 w-full"
          onClick={() => onMoveToInProgress(item)}
        >
          Folyamatban →
        </Button>
      )}
      {onComplete && (
        <Button
          size="sm"
          className="h-11 w-full"
          onClick={() => onComplete(item)}
        >
          ✓ Kész
        </Button>
      )}
    </div>
  )
}
