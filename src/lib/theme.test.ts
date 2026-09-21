import { describe, expect, it } from 'vitest'
import { DEFAULT_THEME, applyTheme, parseStoredTheme, resolveMode } from './theme'

describe('parseStoredTheme', () => {
  it('returns defaults for null', () => expect(parseStoredTheme(null)).toEqual(DEFAULT_THEME))
  it('returns defaults for invalid JSON', () => expect(parseStoredTheme('{nope')).toEqual(DEFAULT_THEME))
  it('returns defaults for a non-object', () => expect(parseStoredTheme('42')).toEqual(DEFAULT_THEME))
  it('keeps a valid pair', () => {
    expect(parseStoredTheme('{"mode":"dark","accent":"olive"}')).toEqual({ mode: 'dark', accent: 'olive' })
  })
  it('falls back only for the unknown field', () => {
    expect(parseStoredTheme('{"mode":"dark","accent":"pink"}')).toEqual({ mode: 'dark', accent: 'wine' })
    expect(parseStoredTheme('{"mode":"sepia","accent":"night"}')).toEqual({ mode: 'system', accent: 'night' })
  })
})

describe('resolveMode', () => {
  it('passes explicit modes through regardless of OS', () => {
    expect(resolveMode('light', true)).toBe('light')
    expect(resolveMode('dark', false)).toBe('dark')
  })
  it('follows the OS in system mode', () => {
    expect(resolveMode('system', true)).toBe('dark')
    expect(resolveMode('system', false)).toBe('light')
  })
})

describe('applyTheme', () => {
  function fakeRoot() {
    const classes = new Set<string>()
    return {
      classes,
      classList: {
        toggle(token: string, force?: boolean) {
          if (force ?? !classes.has(token)) classes.add(token)
          else classes.delete(token)
          return classes.has(token)
        },
      },
      dataset: {} as Record<string, string | undefined>,
      style: { colorScheme: '' },
    }
  }

  it('sets dark class, accent and color-scheme', () => {
    const root = fakeRoot()
    applyTheme(root, 'dark', 'amber')
    expect(root.classes.has('dark')).toBe(true)
    expect(root.dataset.accent).toBe('amber')
    expect(root.style.colorScheme).toBe('dark')
  })
  it('removes dark class when switching back to light', () => {
    const root = fakeRoot()
    applyTheme(root, 'dark', 'wine')
    applyTheme(root, 'light', 'wine')
    expect(root.classes.has('dark')).toBe(false)
    expect(root.style.colorScheme).toBe('light')
  })
})
