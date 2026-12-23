import type { EmailFormat, EmailMessage, ParseWarning } from '../models/email'
import type { ContainerEntry, DetectionResult, ParseOptions, ParseOutcome, ResourceLimits } from './types'
import { LimitError, ParseError } from './types'

/** Throws the abort reason (or a cancellation error) when the operation was cancelled or timed out. */
export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return
  const reason: unknown = signal.reason
  if (reason instanceof ParseError) throw reason
  throw new ParseError('cancelled', 'Parsing was cancelled.')
}

/** Yields to the event loop so cancellation and progress messages can be processed. */
export function yieldToEventLoop(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0))
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MiB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GiB`
}

export function extensionOf(filename: string | undefined): string {
  if (!filename) return ''
  const match = /\.([A-Za-z0-9]+)$/.exec(filename)
  return match ? `.${match[1].toLowerCase()}` : ''
}

/** Collects warnings, errors and limit notices and produces a ParseOutcome. */
export class OutcomeBuilder {
  readonly format: EmailFormat
  readonly detection: DetectionResult
  readonly messages: EmailMessage[] = []
  entries: ContainerEntry[] = []
  folders?: string[]
  readonly warnings: ParseWarning[] = []
  readonly errors: ParseWarning[] = []
  readonly limitsReached: { limit: keyof ResourceLimits; message: string }[] = []
  readonly extracted = new Set<string>()
  selectedEntry?: number
  private readonly started = Date.now()

  constructor(format: EmailFormat, detection: DetectionResult) {
    this.format = format
    this.detection = detection
  }

  warn(code: string, message: string, severity: ParseWarning['severity'] = 'warning'): void {
    this.warnings.push({ code, message, severity })
  }

  error(code: string, message: string): void {
    this.errors.push({ code, message, severity: 'error' })
  }

  limit(limit: keyof ResourceLimits, message: string): void {
    if (this.limitsReached.some(entry => entry.limit === limit && entry.message === message)) return
    this.limitsReached.push({ limit, message })
    this.warn(`limit.${limit}`, message)
  }

  addMessage(message: EmailMessage): number {
    this.messages.push(message)
    message.extractedFields.forEach(field => this.extracted.add(field))
    return this.messages.length - 1
  }

  /** Records a thrown error; LimitErrors also populate `limitsReached`. */
  fail(error: unknown): void {
    if (error instanceof LimitError) {
      this.limit(error.limit, error.message)
      this.error(error.code, error.message)
    } else if (error instanceof ParseError) {
      this.error(error.code, error.message)
    } else {
      this.error('internal', `Unexpected parser failure: ${error instanceof Error ? error.message : String(error)}. The file may be corrupt or use an unsupported variant.`)
    }
  }

  build(): ParseOutcome {
    let status: ParseOutcome['status']
    if (this.messages.length === 0) status = 'failed'
    else if (this.errors.length > 0 || this.limitsReached.length > 0 || this.entries.some(entry => entry.status === 'error')) status = 'partial'
    else status = 'success'
    return {
      format: this.format,
      detection: this.detection,
      status,
      messages: this.messages,
      entries: this.entries,
      folders: this.folders,
      warnings: this.warnings,
      errors: this.errors,
      extractedFields: [...this.extracted],
      limitsReached: this.limitsReached,
      durationMs: Date.now() - this.started,
      selectedEntry: this.selectedEntry,
    }
  }
}

export function failedOutcome(format: EmailFormat, detection: DetectionResult, error: unknown): ParseOutcome {
  const builder = new OutcomeBuilder(format, detection)
  builder.fail(error)
  return builder.build()
}

/** Resolves which container entry to parse and validates it. */
export function selectEntryPosition(options: ParseOptions, count: number): number {
  const requested = options.entryPosition ?? 0
  if (count === 0) return -1
  if (!Number.isInteger(requested) || requested < 0 || requested >= count) {
    throw new ParseError('container.entry-out-of-range', `Entry ${requested} does not exist; the container lists ${count} entries.`)
  }
  return requested
}
