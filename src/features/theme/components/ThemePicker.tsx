import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import { ComputerIcon, Moon02Icon, Sun03Icon, Tick02Icon } from '@hugeicons/core-free-icons'
import { ACCENTS, ACCENT_LABELS, THEME_MODES, THEME_MODE_LABELS, type ThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { useTheme } from '../ThemeContext'

const MODE_ICONS: Record<ThemeMode, IconSvgElement> = {
  light: Sun03Icon,
  dark: Moon02Icon,
  system: ComputerIcon,
}

/** Full appearance picker for the admin settings page. */
export function ThemePicker() {
  const { mode, accent, setMode, setAccent } = useTheme()

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-medium">Mód</p>
        <div role="radiogroup" aria-label="Mód" className="grid grid-cols-3 gap-2 sm:max-w-md">
          {THEME_MODES.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                'flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border px-3 py-3 text-sm font-medium transition-colors',
                mode === m
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <HugeiconsIcon icon={MODE_ICONS[m]} size={20} strokeWidth={1.8} />
              {THEME_MODE_LABELS[m]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Akcentszín</p>
        <div role="radiogroup" aria-label="Akcentszín" className="flex flex-wrap gap-3">
          {ACCENTS.map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={accent === a}
              onClick={() => setAccent(a)}
              className={cn(
                'flex min-h-11 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4 text-sm font-medium transition-colors',
                accent === a ? 'border-foreground/40 bg-muted' : 'hover:bg-muted',
              )}
            >
              {/* data-accent scopes --primary to this swatch, so it shows the real token in the current mode */}
              <span
                data-accent={a}
                className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground"
              >
                {accent === a && <HugeiconsIcon icon={Tick02Icon} size={16} strokeWidth={2.5} />}
              </span>
              {ACCENT_LABELS[a]}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
