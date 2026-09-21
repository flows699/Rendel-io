import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import { cn } from '@/lib/utils'

export function StatCard({
  label,
  value,
  icon,
  sub,
  highlight,
  danger,
}: {
  label: string
  value: string
  icon: IconSvgElement
  sub?: string
  highlight?: boolean
  danger?: boolean
}) {
  const alert = danger && highlight
  return (
    <div
      className={cn(
        'space-y-3 rounded-xl border p-5 shadow-xs',
        alert ? 'border-destructive/40 bg-destructive/5' : 'bg-card',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-lg',
            alert ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary',
          )}
        >
          <HugeiconsIcon icon={icon} size={18} strokeWidth={1.8} />
        </span>
      </div>
      <div className="space-y-0.5">
        <p className={cn('text-3xl font-semibold tracking-tight tabular-nums', alert && 'text-destructive')}>
          {value}
        </p>
        {sub != null && <p className="text-xs text-muted-foreground tabular-nums">{sub}</p>}
      </div>
    </div>
  )
}
