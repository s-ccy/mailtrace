import type { AnalysisError } from './context'

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const { name, code } = error as { name?: unknown; code?: unknown }
  return name === 'AbortError' || code === 'cancelled' || code === 'aborted'
}

const GENERIC_RECOVERY = [
  'Try again, or reset the analyser and start over.',
  'If the problem persists, try pasting the raw headers instead of importing the file.',
]

/** Converts thrown errors into user-facing, actionable messages without exposing stack traces. */
export function describeError(error: unknown, stage: 'parse' | 'analyse' | 'verify'): AnalysisError {
  const err = (error && typeof error === 'object' ? error : {}) as { message?: unknown; code?: unknown; name?: unknown }
  const message = typeof err.message === 'string' && err.message ? err.message : String(error ?? 'Unknown error')
  const code = typeof err.code === 'string' ? err.code : undefined

  if (code?.startsWith('limit.')) {
    return {
      title: 'A processing limit was reached',
      message,
      code,
      recovery: [
        'Limits protect your device from very large or malformed input.',
        'You can adjust the message, URL and time limits in Settings, then try again.',
        'For very large mailboxes, export just the message you need as .eml.',
      ],
    }
  }
  if (code === 'timeout' || /time(d)? ?out/i.test(message)) {
    return {
      title: 'Processing took too long',
      message,
      code,
      recovery: ['Increase the processing time limit in Settings, or analyse a smaller file.'],
    }
  }
  const titles = { parse: 'The input could not be parsed', analyse: 'The analysis failed', verify: 'Online verification failed' }
  return { title: titles[stage], message, code, recovery: GENERIC_RECOVERY }
}
