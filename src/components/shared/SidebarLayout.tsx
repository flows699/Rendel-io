import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import { Menu01Icon } from '@hugeicons/core-free-icons'
import { LogoutButton, useAuth } from '@/features/auth'
import { ThemeToggle } from '@/features/theme'
import { cn } from '@/lib/utils'
import { BrandMark } from './BrandMark'

export interface NavItem {
  to: string
  label: string
  icon: IconSvgElement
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

function initials(name: string): string {
  return name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('')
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
  const { user } = useAuth()
  const userName = user?.displayName || user?.email || ''

  return (
    <div className="flex h-dvh bg-background">
      {open && (
        <button
          type="button"
          aria-label="Menü bezárása"
          onClick={close}
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px] md:hidden"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex h-screen w-60 flex-col gap-1 border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground transition-transform duration-200',
          'md:sticky md:top-0 md:z-auto md:translate-x-0 md:self-start',
          open ? 'translate-x-0 shadow-xl' : '-translate-x-full',
        )}
      >
        <NavLink
          to={homePath}
          aria-label={subtitle}
          onClick={close}
          className="mb-5 flex items-center gap-3 rounded-xl px-2 py-2 transition-opacity hover:opacity-80"
        >
          <BrandMark />
          <div className="min-w-0">
            <p className="text-lg font-bold leading-tight tracking-tight">{title}</p>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </NavLink>

        <nav className="flex flex-col gap-0.5">
          {navItems.map(({ to, label, icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              onClick={close}
              className={({ isActive }) =>
                cn(
                  'flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                )
              }
            >
              <HugeiconsIcon icon={icon} size={20} strokeWidth={1.8} />
              <span className="flex-1">{label}</span>
              {badge !== undefined && badge > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-success px-1.5 text-[10px] font-bold text-success-foreground">
                  {badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto space-y-2 border-t border-sidebar-border pt-3">
          <div className="flex items-center gap-2 px-1">
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
            >
              {initials(userName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{userName}</p>
              <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
            </div>
            <ThemeToggle />
          </div>
          <LogoutButton className="w-full" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b bg-sidebar/90 px-2 py-2 backdrop-blur md:hidden">
          <button
            type="button"
            aria-label="Menü megnyitása"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-sidebar-accent"
          >
            <HugeiconsIcon icon={Menu01Icon} size={22} strokeWidth={1.8} />
          </button>
          <BrandMark className="size-8" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-bold leading-tight tracking-tight">{title}</p>
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          </div>
          <ThemeToggle />
        </div>
        {children}
      </div>
    </div>
  )
}
