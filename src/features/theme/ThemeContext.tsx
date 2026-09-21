import { createContext, useContext, useEffect, useState } from 'react'
import {
  applyTheme,
  readStoredTheme,
  resolveMode,
  writeStoredTheme,
  type Accent,
  type ThemeMode,
  type ThemePrefs,
} from '@/lib/theme'

type ThemeState = ThemePrefs & {
  /** The mode actually shown — `system` resolved against the OS preference. */
  resolved: 'light' | 'dark'
  setMode: (mode: ThemeMode) => void
  setAccent: (accent: Accent) => void
}

const ThemeContext = createContext<ThemeState | null>(null)

const DARK_QUERY = '(prefers-color-scheme: dark)'

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<ThemePrefs>(readStoredTheme)
  const [prefersDark, setPrefersDark] = useState(() => window.matchMedia(DARK_QUERY).matches)

  // Follow OS changes live; only matters in `system` mode, but cheap to keep.
  useEffect(() => {
    const mql = window.matchMedia(DARK_QUERY)
    const onChange = (e: MediaQueryListEvent) => setPrefersDark(e.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  const resolved = resolveMode(prefs.mode, prefersDark)

  useEffect(() => {
    applyTheme(document.documentElement, resolved, prefs.accent)
  }, [resolved, prefs.accent])

  function update(next: ThemePrefs) {
    setPrefs(next)
    writeStoredTheme(next)
  }

  const value: ThemeState = {
    ...prefs,
    resolved,
    setMode: (mode) => update({ ...prefs, mode }),
    setAccent: (accent) => update({ ...prefs, accent }),
  }

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
