import { describe, expect, it, vi, afterEach } from 'vitest'
import { act, render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SettingsProvider } from '../../../src/app/settings/SettingsProvider'
import { useSettings } from '../../../src/app/settings/context'
import { SETTINGS_STORAGE_KEY, parseSettings } from '../../../src/app/settings/schema'
import { SettingsPage } from '../../../src/features/settings/SettingsPage'

type Listener = (event: MediaQueryListEvent) => void

function mockMatchMedia(initialDark: boolean) {
  let dark = initialDark
  const listeners = new Set<Listener>()
  window.matchMedia = vi.fn((query: string) => ({
    get matches() {
      return query.includes('dark') ? dark : false
    },
    media: query,
    onchange: null,
    addEventListener: (_: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_: string, listener: Listener) => listeners.delete(listener),
    addListener: (listener: Listener) => listeners.add(listener),
    removeListener: (listener: Listener) => listeners.delete(listener),
    dispatchEvent: () => true,
  })) as unknown as typeof window.matchMedia
  return {
    setDark(value: boolean) {
      dark = value
      listeners.forEach(listener => listener({ matches: value } as MediaQueryListEvent))
    },
  }
}

function renderSettings() {
  return render(
    <SettingsProvider>
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    </SettingsProvider>,
  )
}

afterEach(() => {
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.style.colorScheme = ''
})

describe('theme setting', () => {
  it('defaults to System default and follows the system colour scheme', () => {
    const media = mockMatchMedia(false)
    renderSettings()
    expect(within(screen.getByRole('group', { name: 'Theme' })).getByRole('radio', { name: /System default/ })).toBeChecked()
    expect(document.documentElement.dataset.theme).toBe('light')
    act(() => media.setDark(true))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })

  it('applies and persists an explicit theme', () => {
    mockMatchMedia(false)
    const { unmount } = renderSettings()
    fireEvent.click(screen.getByRole('radio', { name: /^Dark/ }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}').theme).toBe('dark')
    unmount()

    document.documentElement.removeAttribute('data-theme')
    renderSettings()
    expect(screen.getByRole('radio', { name: /^Dark/ })).toBeChecked()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('ignores the system scheme when a theme is chosen explicitly', () => {
    const media = mockMatchMedia(true)
    function Probe() {
      const { update } = useSettings()
      return <button onClick={() => update(current => ({ ...current, theme: 'light' }))}>light</button>
    }
    render(
      <SettingsProvider>
        <Probe />
      </SettingsProvider>,
    )
    expect(document.documentElement.dataset.theme).toBe('dark')
    fireEvent.click(screen.getByText('light'))
    act(() => media.setDark(true))
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('falls back to defaults for invalid stored settings', () => {
    expect(parseSettings({ theme: 'neon', onlineVerification: { enabled: 'yes' } }).theme).toBe('system')
    expect(parseSettings('garbage').onlineVerification.enabled).toBe(false)
  })
})
