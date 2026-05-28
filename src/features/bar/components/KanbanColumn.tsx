import { Badge } from '@/components/ui/badge'

interface Props {
  title: string
  count: number
  accentClass?: string
  children: React.ReactNode
}

export function KanbanColumn({
  title,
  count,
  accentClass = '',
  children,
}: Props) {
  return (
    <div className="flex min-h-0 flex-col rounded-xl bg-muted/50 p-3">
      <div className="mb-3 flex items-center gap-2">
        <h2 className={`font-semibold ${accentClass}`}>{title}</h2>
        <Badge variant="secondary" className="tabular-nums">
          {count}
        </Badge>
      </div>
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto">
        {count === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nincs tétel
          </p>
        )}
        {children}
      </div>
    </div>
  )
}
