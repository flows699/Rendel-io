import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { LogoutButton } from '@/features/auth'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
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
 * Shared sidebar layout used by both the admin and waiter areas.
 * Keeps the visual shell identical across roles; the caller controls
 * which nav items appear and what is rendered in the content area.
 */
export function SidebarLayout({ title, subtitle, homePath, navItems, children }: Props) {
  return (
    <div className="flex min-h-screen bg-muted/30">
      <aside className="sticky top-0 flex h-screen w-60 flex-col gap-1 border-r bg-card p-4 shadow-sm self-start">
        <div className="mb-6 px-3">
          <NavLink
            to={homePath}
            aria-label={subtitle}
            className="block hover:opacity-80 transition-opacity"
          >
            <p className="text-xl font-bold text-primary tracking-tight">{title}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
          </NavLink>
        </div>
        <nav className="flex flex-col gap-1">
          {navItems.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto">
          <LogoutButton />
        </div>
      </aside>
      {children}
    </div>
  )
}
