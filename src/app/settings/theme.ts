import type { MotionPreference, ThemePreference } from './schema'

export type ResolvedTheme = 'light' | 'dark'

const DARK_QUERY = '(prefers-color-scheme: dark)'

function darkMediaQuery(): MediaQueryList | undefined {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
  return window.matchMedia(DARK_QUERY)
}

export function systemPrefersDark(): boolean {
  return darkMediaQuery()?.matches ?? false
}

export function resolveTheme(preference: ThemePreference, prefersDark = systemPrefersDark()): ResolvedTheme {
  if (preference === 'light' || preference === 'dark') return preference
  return prefersDark ? 'dark' : 'light'
}

export function applyTheme(preference: ThemePreference, root: HTMLElement = document.documentElement): ResolvedTheme {
  const resolved = resolveTheme(preference)
  root.dataset.theme = resolved
  root.dataset.themePreference = preference
  root.style.colorScheme = resolved
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = resolved === 'dark' ? '#0a1020' : '#0f172a'
  return resolved
}

export function applyMotion(preference: MotionPreference, root: HTMLElement = document.documentElement): void {
  if (preference === 'system') delete root.dataset.motion
  else root.dataset.motion = preference
}

/** Subscribes to OS colour-scheme changes; returns an unsubscribe function. */
export function onSystemThemeChange(listener: (prefersDark: boolean) => void): () => void {
  const query = darkMediaQuery()
  if (!query) return () => {}
  const handler = (event: MediaQueryListEvent) => listener(event.matches)
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', handler)
    return () => query.removeEventListener('change', handler)
  }
  query.addListener(handler)
  return () => query.removeListener(handler)
}
