import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { BarItem } from '../hooks/useBarItems'

interface Props {
  item: BarItem
  onMoveToInProgress?: (item: BarItem) => void
  onMoveBack?: (item: BarItem) => void
  onComplete?: (item: BarItem) => Promise<void>
  onReverse?: (item: BarItem, target: 'new' | 'cancelled') => void
}

export function OrderItemCard({
  item,
  onMoveToInProgress,
  onMoveBack,
  onComplete,
  onReverse,
}: Props) {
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
      {onMoveBack && (
        <Button
          size="sm"
          variant="ghost"
          className="mt-1 h-11 w-full text-muted-foreground"
          onClick={() => onMoveBack(item)}
        >
          ← Vissza az újakhoz
        </Button>
      )}
      {onReverse && (
        <div className="mt-1 flex gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-11 flex-1 text-muted-foreground"
            onClick={() => onReverse(item, 'new')}
          >
            Újrakészítés
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-11 flex-1 text-muted-foreground"
            onClick={() => onReverse(item, 'cancelled')}
          >
            Sztornó
          </Button>
        </div>
      )}
    </div>
  )
}
