import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClipboardAccessError, detectPlatform, readClipboardText, saveTextFile } from '../../../src/platform/platform'

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
}

describe('platform helpers', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
    setClipboard(undefined)
    vi.restoreAllMocks()
  })

  it('detects the web and Tauri shells', () => {
    expect(detectPlatform()).toBe('web')
    ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
    expect(detectPlatform()).toBe('tauri')
  })

  it('saves text through a temporary download link', () => {
    const createObjectURL = vi.fn(() => 'blob:test')
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    saveTextFile('report.md', '# Report', 'text/markdown')
    expect(createObjectURL).toHaveBeenCalledOnce()
    const anchor = click.mock.contexts[0] as HTMLAnchorElement
    expect(anchor.download).toBe('report.md')
    expect(document.querySelector('a[download]')).toBeNull()
  })

  it('reads clipboard text and explains failures', async () => {
    await expect(readClipboardText()).rejects.toMatchObject({ reason: 'unsupported' })
    setClipboard({ readText: () => Promise.resolve('Received: x') })
    await expect(readClipboardText()).resolves.toBe('Received: x')
    setClipboard({ readText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) })
    const denied = await readClipboardText().catch((e: unknown) => e)
    expect(denied).toBeInstanceOf(ClipboardAccessError)
    expect(denied).toMatchObject({ reason: 'denied' })
    setClipboard({ readText: () => Promise.reject(new Error('busy')) })
    await expect(readClipboardText()).rejects.toMatchObject({ reason: 'failed' })
  })
})
