import { HugeiconsIcon } from '@hugeicons/react'
import { Moon02Icon, Sun03Icon } from '@hugeicons/core-free-icons'
import { useTheme } from '../ThemeContext'

/**
 * One-tap light/dark switch for the sidebar. Waiters and bartenders have no
 * settings page, and a dim bar at night is exactly when they need it.
 */
export function ThemeToggle() {
  const { resolved, setMode } = useTheme()
  const next = resolved === 'dark' ? 'light' : 'dark'

  return (
    <button
      type="button"
      onClick={() => setMode(next)}
      aria-label={next === 'dark' ? 'Sötét mód' : 'Világos mód'}
      title={next === 'dark' ? 'Sötét mód' : 'Világos mód'}
      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
    >
      <HugeiconsIcon icon={resolved === 'dark' ? Sun03Icon : Moon02Icon} size={20} strokeWidth={1.8} />
    </button>
  )
}
