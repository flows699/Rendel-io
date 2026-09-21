import type { ReactNode } from 'react'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import { cn } from '@/lib/utils'

/** Titled card shell shared by the dashboard widgets, so they line up in the grid. */
export function DashboardCard({
  title,
  icon,
  aside,
  className,
  children,
}: {
  title: string
  icon: IconSvgElement
  /** Small status text on the right of the title (e.g. a count) */
  aside?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs', className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium uppercase tracking-wide text-muted-foreground">
          <HugeiconsIcon icon={icon} size={16} strokeWidth={1.8} />
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

/** Centered muted line for a widget with nothing to show. */
export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center py-6 text-sm text-muted-foreground">
      {children}
    </div>
  )
}

export function CardSkeleton() {
  return <div className="h-24 flex-1 animate-pulse rounded-lg bg-muted/40" />
}
