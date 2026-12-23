import type { EmailFormat, EmailMessage, ParseWarning } from '../models/email'

/** Random-access byte source so large containers never need to be fully loaded. */
export interface ByteSource {
  readonly size: number
  readonly name?: string
  /** Reads `length` bytes from `offset`; returns fewer bytes only at end of source. */
  read(offset: number, length: number): Promise<Uint8Array>
}

export function byteSourceFromBytes(bytes: Uint8Array, name?: string): ByteSource {
  return {
    size: bytes.byteLength,
    name,
    read: async (offset, length) => bytes.subarray(offset, Math.min(bytes.byteLength, offset + length)),
  }
}

export function byteSourceFromBlob(blob: Blob, name?: string): ByteSource {
  return {
    size: blob.size,
    name,
    read: async (offset, length) => new Uint8Array(await blob.slice(offset, Math.min(blob.size, offset + length)).arrayBuffer()),
  }
}

export interface ResourceLimits {
  /** Maximum size of a single-message file (EML/MSG) or pasted text. */
  maxMessageBytes: number
  /** Maximum size of a container file (MBOX/PST/OST), read incrementally. */
  maxContainerBytes: number
  /** Maximum number of messages extracted from a container. */
  maxMessages: number
  /** Maximum characters of body text/HTML retained per message. */
  maxBodyChars: number
  /** Maximum attachment metadata entries per message. */
  maxAttachments: number
  /** Maximum wall-clock parsing time per request in milliseconds. */
  maxParseMs: number
  /** Maximum URL occurrences extracted per message. */
  maxUrls: number
  /** Maximum size of a header block in bytes. */
  maxHeaderBytes: number
}

const MiB = 1024 * 1024

export const DEFAULT_LIMITS: ResourceLimits = {
  maxMessageBytes: 25 * MiB,
  maxContainerBytes: 2048 * MiB,
  maxMessages: 500,
  maxBodyChars: 2_000_000,
  maxAttachments: 100,
  maxParseMs: 120_000,
  maxUrls: 500,
  maxHeaderBytes: 512 * 1024,
}

export type SupportLevel = 'full' | 'partial' | 'best-effort' | 'unsupported'

export interface ParserCapabilities {
  format: EmailFormat
  label: string
  extensions: string[]
  supportLevel: SupportLevel
  /** Human-readable list of what this adapter can extract. */
  extracts: string[]
  limitations: string[]
  /** Whether DKIM can be independently verified from this format's output. */
  dkimVerifiable: boolean
}

export interface DetectionResult {
  format: EmailFormat
  confidence: 'high' | 'medium' | 'low'
  /** Evidence used, e.g. "OLE compound-file signature D0 CF 11 E0". */
  reason: string
}

export interface ValidationResult {
  valid: boolean
  problems: string[]
}

export interface ParseProgress {
  stage: string
  /** Messages (or units) processed so far, when countable. */
  processed?: number
  /** Total when genuinely known; omit to show indeterminate progress. */
  total?: number
}

export interface ParseOptions {
  limits: ResourceLimits
  signal?: AbortSignal
  onProgress?: (progress: ParseProgress) => void
  filename?: string
  /**
   * Container formats (MBOX/PST/OST): position of the entry to parse fully. All entries are
   * listed with previews; only the selected one (default 0) is parsed into `messages`.
   */
  entryPosition?: number
}

export interface ContainerEntry {
  /** Index into ParseOutcome.messages when status is 'ok'. */
  messageIndex?: number
  /** Position within the container (0-based). */
  position: number
  folderPath?: string
  subject?: string
  from?: string
  date?: string
  status: 'ok' | 'error' | 'skipped'
  error?: string
}

export interface ParseOutcome {
  format: EmailFormat
  detection: DetectionResult
  status: 'success' | 'partial' | 'failed'
  messages: EmailMessage[]
  entries: ContainerEntry[]
  /** Folder paths discovered (PST/OST). */
  folders?: string[]
  warnings: ParseWarning[]
  errors: ParseWarning[]
  /** Fields successfully extracted across messages, for honest capability reporting. */
  extractedFields: string[]
  /** Limits that were reached, with an explanation of what may be incomplete. */
  limitsReached: { limit: keyof ResourceLimits; message: string }[]
  durationMs: number
  /** Container formats: position of the entry parsed into `messages` (see ParseOptions.entryPosition). */
  selectedEntry?: number
}

export interface EmailParserAdapter {
  readonly format: EmailFormat
  readonly capabilities: ParserCapabilities
  /** Identify the format from the first bytes (up to 64 KiB). Never trust extensions alone. */
  sniff(head: Uint8Array, filename?: string): DetectionResult | null
  validate(source: ByteSource): Promise<ValidationResult>
  parse(source: ByteSource, options: ParseOptions): Promise<ParseOutcome>
}

export class ParseError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'ParseError'
    this.code = code
  }
}

export class LimitError extends ParseError {
  readonly limit: keyof ResourceLimits
  constructor(limit: keyof ResourceLimits, message: string) {
    super(`limit.${limit}`, message)
    this.name = 'LimitError'
    this.limit = limit
  }
}
