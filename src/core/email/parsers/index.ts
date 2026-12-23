import type { EmailFormat } from '../models/email'
import { failedOutcome, formatBytes } from './common'
import { detectFormat } from './detect'
import type { FormatDetection } from './detect'
import { emlAdapter } from './eml'
import { mboxAdapter } from './mbox'
import { msgAdapter } from './msg'
import { ostAdapter, pstAdapter } from './pst'
import { parseTextInput as parseTextCore, rawHeadersAdapter } from './rawHeaders'
import type { TextParseOptions } from './rawHeaders'
import type { ByteSource, EmailParserAdapter, ParseOptions, ParseOutcome, ParserCapabilities, ResourceLimits } from './types'
import { LimitError, ParseError } from './types'

export { detectFormat, detectFromHead } from './detect'
export type { FormatDetection } from './detect'
export type { TextParseOptions } from './rawHeaders'

export const PARSER_ADAPTERS: readonly EmailParserAdapter[] = [rawHeadersAdapter, emlAdapter, mboxAdapter, msgAdapter, pstAdapter, ostAdapter]

/** Per-format support levels, extracted data and limitations, rendered by the UI and docs. */
export const SUPPORT_MATRIX: readonly ParserCapabilities[] = PARSER_ADAPTERS.map(adapter => adapter.capabilities)

export function getAdapter(format: EmailFormat): EmailParserAdapter | undefined {
  return PARSER_ADAPTERS.find(adapter => adapter.format === format)
}

const CONTAINER_FORMATS = new Set<EmailFormat>(['mbox', 'pst', 'ost'])

/**
 * Runs `task` with an internal abort signal that fires on the caller's signal or after
 * `limits.maxParseMs`. The returned promise settles as soon as either happens, even if the
 * parser is waiting on I/O; CPU-bound work is stopped by terminating the worker.
 */
async function withDeadline(limits: ResourceLimits, signal: AbortSignal | undefined, task: (signal: AbortSignal) => Promise<ParseOutcome>): Promise<ParseOutcome> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let onAbort: (() => void) | undefined
  const stopped = new Promise<never>((_, reject) => {
    const fail = (reason: ParseError) => {
      controller.abort(reason)
      reject(reason)
    }
    onAbort = () => fail(new ParseError('cancelled', 'Parsing was cancelled.'))
    if (signal?.aborted) onAbort()
    else signal?.addEventListener('abort', onAbort, { once: true })
    if (Number.isFinite(limits.maxParseMs) && limits.maxParseMs > 0) {
      timer = setTimeout(() => fail(new LimitError('maxParseMs', `Parsing took longer than ${Math.round(limits.maxParseMs / 1000)} seconds and was stopped. The file may be very large or damaged; raise the time limit or export a smaller set of messages.`)), limits.maxParseMs)
    }
  })
  stopped.catch(() => undefined)
  try {
    return await Promise.race([task(controller.signal), stopped])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    if (onAbort) signal?.removeEventListener('abort', onAbort)
  }
}

export interface SourceParseOptions extends Omit<ParseOptions, 'signal'> {
  signal?: AbortSignal
  /** Skip detection and use this format (tests and explicit user choice). */
  format?: EmailFormat
}

/** Detects the format by content signature and parses with the matching adapter. Never throws for bad input. */
export async function parseSource(source: ByteSource, options: SourceParseOptions): Promise<ParseOutcome> {
  const started = Date.now()
  let detection: FormatDetection | undefined
  try {
    options.onProgress?.({ stage: 'Detecting format' })
    detection = await detectFormat(source, options.filename)
    const format = options.format ?? detection.format
    const adapter = getAdapter(format)
    if (!adapter) {
      throw new ParseError('detect.unknown-format', `MailTrace could not identify this file as an email. ${detection.reason} Supported inputs are pasted headers, .eml, .mbox, .msg, .pst and .ost files.`)
    }
    const limit = CONTAINER_FORMATS.has(format) ? options.limits.maxContainerBytes : options.limits.maxMessageBytes
    if (source.size > limit) {
      throw new LimitError(CONTAINER_FORMATS.has(format) ? 'maxContainerBytes' : 'maxMessageBytes', `The ${format.toUpperCase()} file is ${formatBytes(source.size)}, larger than the ${formatBytes(limit)} limit. Raise the limit in settings or import a smaller export.`)
    }
    const found = detection
    const outcome = await withDeadline(options.limits, options.signal, signal => adapter.parse(source, { ...options, signal }))
    outcome.detection = options.format && options.format !== found.format ? outcome.detection : { format: found.format, confidence: found.confidence, reason: found.reason }
    outcome.warnings.unshift(...found.warnings)
    outcome.durationMs = Date.now() - started
    return outcome
  } catch (error) {
    const format = detection?.format ?? 'unknown'
    const outcome = failedOutcome(format, detection ?? { format, confidence: 'low', reason: 'Detection did not complete.' }, error)
    if (detection) outcome.warnings.unshift(...detection.warnings)
    outcome.durationMs = Date.now() - started
    return outcome
  }
}

/** Parses pasted text (header block or complete message) with validation, cancellation and a time limit. */
export async function parseTextInput(text: string, options: TextParseOptions): Promise<ParseOutcome> {
  try {
    return await withDeadline(options.limits, options.signal, signal => parseTextCore(text, { ...options, signal }))
  } catch (error) {
    return failedOutcome('raw-headers', { format: 'raw-headers', confidence: 'low', reason: 'Pasted text.' }, error)
  }
}
