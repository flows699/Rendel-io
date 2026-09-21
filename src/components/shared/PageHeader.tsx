import type { ReactNode } from 'react'

interface Props {
  title: string
  /** One short line under the title saying what the page is for */
  description?: ReactNode
  /** Buttons rendered on the right (wrap below the title on narrow screens) */
  actions?: ReactNode
}

/** Shared page title block so every admin page starts with the same rhythm. */
export function PageHeader({ title, description, actions }: Props) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <div className="text-sm text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
