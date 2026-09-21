import { z } from 'zod'

// Theme is a per-device preference (see docs/DECISIONS.md): the bar tablet can
// run dark while the office laptop stays light, so it lives in localStorage,
// not Firestore. index.html duplicates the key and defaults in a tiny inline
// script so the correct theme is applied before React paints.

export const THEME_MODES = ['light', 'dark', 'system'] as const
export type ThemeMode = (typeof THEME_MODES)[number]

export const ACCENTS = ['wine', 'olive', 'night', 'amber'] as const
export type Accent = (typeof ACCENTS)[number]

export const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  light: 'Világos',
  dark: 'Sötét',
  system: 'Rendszer',
}

export const ACCENT_LABELS: Record<Accent, string> = {
  wine: 'Borvörös',
  olive: 'Olíva',
  night: 'Éjkék',
  amber: 'Borostyán',
}

export const STORAGE_KEY = 'rendelio-theme'

const ThemePrefsSchema = z.object({
  mode: z.enum(THEME_MODES).catch('system'),
  accent: z.enum(ACCENTS).catch('wine'),
})
export type ThemePrefs = z.infer<typeof ThemePrefsSchema>

export const DEFAULT_THEME: ThemePrefs = { mode: 'system', accent: 'wine' }

/** Parses the stored JSON; anything malformed falls back field-by-field to the defaults. */
export function parseStoredTheme(raw: string | null): ThemePrefs {
  if (raw == null) return DEFAULT_THEME
  try {
    const parsed = ThemePrefsSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

export function resolveMode(mode: ThemeMode, prefersDark: boolean): 'light' | 'dark' {
  if (mode === 'system') return prefersDark ? 'dark' : 'light'
  return mode
}

/** Structural subset of HTMLElement, so the function is testable without a DOM. */
interface ThemeRoot {
  classList: { toggle(token: string, force?: boolean): boolean }
  dataset: Record<string, string | undefined>
  style: { colorScheme: string }
}

export function applyTheme(root: ThemeRoot, resolved: 'light' | 'dark', accent: Accent) {
  root.classList.toggle('dark', resolved === 'dark')
  root.dataset.accent = accent
  root.style.colorScheme = resolved
}

export function readStoredTheme(): ThemePrefs {
  try {
    return parseStoredTheme(localStorage.getItem(STORAGE_KEY))
  } catch {
    // Storage can throw in private mode or with site data blocked
    return DEFAULT_THEME
  }
}

export function writeStoredTheme(prefs: ThemePrefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Non-critical: the theme still applies for this session
  }
}
