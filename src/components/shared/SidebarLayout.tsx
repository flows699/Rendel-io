import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { LogoutButton } from '@/features/auth'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  /** Optional count rendered as a badge next to the label (e.g. ready items) */
  badge?: number
}

interface Props {
  /** Bold headline shown at the top of the sidebar (e.g. "Rendel.io") */
  title: string
  /** Subtitle shown below the headline (e.g. "Adminisztráció" / "Pincér") */
  subtitle: string
  /** Relative path used for the brand link (e.g. "dashboard" / "tables") */
  homePath: string
  /** Navigation links rendered below the brand block */
  navItems: NavItem[]
  /** The main content area — each area provides its own <main> with routes */
  children: ReactNode
}

/**
 * Shared sidebar layout used by all three role areas.
 * Keeps the visual shell identical across roles; the caller controls
 * which nav items appear and what is rendered in the content area.
 *
 * Below `md` the sidebar becomes an off-canvas drawer opened from a top bar —
 * waiters work on tablets and phones, where a permanent 240px rail would eat
 * a third of the viewport. Implemented with plain state + transforms rather
 * than pulling in shadcn's `sheet` (see docs/DECISIONS.md).
 */
export function SidebarLayout({ title, subtitle, homePath, navItems, children }: Props) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return (
    <div className="flex min-h-screen bg-muted/30">
      {open && (
        <button
          type="button"
          aria-label="Menü bezárása"
          onClick={close}
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex h-screen w-60 flex-col gap-1 border-r bg-card p-4 shadow-sm transition-transform duration-200',
          'md:sticky md:top-0 md:z-auto md:translate-x-0 md:self-start',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="mb-6 px-3">
          <NavLink
            to={homePath}
            aria-label={subtitle}
            onClick={close}
            className="block hover:opacity-80 transition-opacity"
          >
            <p className="text-xl font-bold text-primary tracking-tight">{title}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
          </NavLink>
        </div>
        <nav className="flex flex-col gap-1">
          {navItems.map(({ to, label, badge }) => (
            <NavLink
              key={to}
              to={to}
              onClick={close}
              className={({ isActive }) =>
                cn(
                  'flex min-h-11 items-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )
              }
            >
              <span className="flex-1">{label}</span>
              {badge !== undefined && badge > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-success px-1.5 text-[10px] font-bold text-white">
                  {badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto">
          <LogoutButton />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b bg-card px-2 py-2 md:hidden">
          <button
            type="button"
            aria-label="Menü megnyitása"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-xl hover:bg-accent"
          >
            ☰
          </button>
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-primary tracking-tight">{title}</p>
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}
