import { Capacitor } from '@capacitor/core'

export type Platform = 'web' | 'tauri' | 'android'

/** Identifies the runtime shell: Tauri desktop, Capacitor Android, or a plain browser. */
export function detectPlatform(): Platform {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) return 'tauri'
  try {
    if (Capacitor.isNativePlatform()) return 'android'
  } catch {
    // Capacitor is not initialised outside the native shell.
  }
  return 'web'
}

/**
 * Saves text through a browser download (Blob + temporary anchor). This also works inside the
 * Tauri and Capacitor webviews, but there it relies on the webview's download handling (on Android
 * the file goes to Downloads, or the save may be blocked); native save dialogs are not used yet.
 */
export function saveTextFile(name: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export type ClipboardFailure = 'unsupported' | 'denied' | 'failed'

/** Thrown by readClipboardText with a user-facing message and the failure reason. */
export class ClipboardAccessError extends Error {
  readonly reason: ClipboardFailure
  constructor(reason: ClipboardFailure, message: string) {
    super(message)
    this.name = 'ClipboardAccessError'
    this.reason = reason
  }
}

/** Reads clipboard text; throws ClipboardAccessError when unsupported or when permission is refused. */
export async function readClipboardText(): Promise<string> {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
  if (!clipboard?.readText) {
    throw new ClipboardAccessError('unsupported', 'Reading the clipboard is not supported here. Paste with Ctrl+V (or long-press and Paste) instead.')
  }
  try {
    return await clipboard.readText()
  } catch (error) {
    const name = typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : ''
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new ClipboardAccessError('denied', 'Clipboard access was refused. Allow clipboard access for this app, or paste with Ctrl+V instead.')
    }
    throw new ClipboardAccessError('failed', `The clipboard could not be read${error instanceof Error && error.message ? `: ${error.message}` : ''}. Paste with Ctrl+V instead.`)
  }
}
