/**
 * Common internal email representation shared by every parser adapter and the
 * analysis engine. Original values are always preserved alongside normalised ones.
 */

export type EmailFormat = 'raw-headers' | 'eml' | 'mbox' | 'msg' | 'pst' | 'ost' | 'unknown'

export type WarningSeverity = 'info' | 'warning' | 'error'

export interface ParseWarning {
  /** Stable machine-readable code, e.g. `header.malformed-line`. */
  code: string
  message: string
  severity: WarningSeverity
}

export interface HeaderField {
  /** Field name exactly as it appeared (original case). */
  name: string
  /** Lower-cased field name for case-insensitive lookup. */
  key: string
  /** Original raw field including the name, folding whitespace and line breaks. */
  raw: string
  /** Unfolded value (CRLF + WSP replaced by a single space, trimmed). */
  value: string
  /** Value with RFC 2047 encoded-words decoded where relevant. */
  decoded: string
  /** Zero-based position in the original header order. */
  index: number
  /** One-based line number where the field starts within the header block. */
  line: number
  /** Syntax problems detected for this field. */
  anomalies: string[]
}

export interface MailAddress {
  /** Original text for this single address (mailbox) as it appeared. */
  raw: string
  /** Decoded display name, empty when absent. */
  displayName: string
  /** addr-spec, e.g. `user@example.com`; empty when unparseable. */
  address: string
  localPart: string
  /** Lower-cased domain without trailing dot; empty when unavailable. */
  domain: string
  /** Group name when the mailbox appeared inside an RFC 5322 group. */
  group?: string
  valid: boolean
  problems: string[]
}

export interface DateValue {
  raw: string
  /** ISO-8601 string when the value could be parsed. */
  iso?: string
  valid: boolean
}

export interface AttachmentMetadata {
  filename: string
  mimeType: string
  /** Size in bytes of the decoded content where known, otherwise -1. */
  size: number
  disposition?: string
  contentId?: string
  /** MIME part path, e.g. `1.2`. */
  partPath?: string
  /** Attachment metadata is extracted only; content is never opened or executed. */
  warnings: string[]
}

export interface MimePartInfo {
  path: string
  contentType: string
  charset?: string
  transferEncoding?: string
  disposition?: string
  filename?: string
  /** Size in bytes where known, otherwise -1. */
  size: number
}

export interface SourceInfo {
  kind: 'paste' | 'file' | 'sample'
  format: EmailFormat
  filename?: string
  /** File size in bytes. */
  size?: number
  sampleId?: string
  /** Position of this message inside a container (MBOX/PST/OST). */
  container?: { index: number; total: number; folderPath?: string }
}

export interface MessageBody {
  text?: string
  /** Raw HTML. NEVER inject into the DOM; render as text only. */
  html?: string
  /** True when any body content was extracted. */
  available: boolean
  /** True when body content was cut because of a resource limit. */
  truncated: boolean
}

export interface ExtractionCapabilities {
  headers: boolean
  /** True when the complete original header block is available (needed for DKIM). */
  completeHeaders: boolean
  body: boolean
  /** True when the original raw body bytes are available (needed for DKIM body hash). */
  rawBody: boolean
  attachments: boolean
  mime: boolean
}

export interface EmailMessage {
  /** Stable identifier within the current session. */
  id: string
  source: SourceInfo
  /** Original header block exactly as received (no trailing blank line). */
  rawHeaders: string
  /** Header fields in original order. */
  headers: HeaderField[]

  // Normalised convenience values (originals remain available in `headers`).
  messageId?: string
  subject?: string
  date?: DateValue
  from: MailAddress[]
  sender?: MailAddress
  replyTo: MailAddress[]
  returnPath?: MailAddress
  to: MailAddress[]
  cc: MailAddress[]
  bcc: MailAddress[]

  body: MessageBody
  /**
   * Original body bytes as a binary string (one char per byte, latin1) for DKIM
   * body-hash verification. Present only when `capabilities.rawBody` is true.
   */
  rawBody?: string
  mime: MimePartInfo[]
  attachments: AttachmentMetadata[]
  warnings: ParseWarning[]
  capabilities: ExtractionCapabilities
  /** Names of the fields/parts actually extracted, for honest capability reporting. */
  extractedFields: string[]
}

/** Header names the analyser treats as important (spec section 5). */
export const PRIORITY_HEADERS = [
  'from', 'sender', 'reply-to', 'return-path', 'to', 'cc', 'date', 'subject', 'message-id',
  'received', 'authentication-results', 'received-spf', 'dkim-signature',
  'arc-authentication-results', 'arc-message-signature', 'arc-seal',
  'mime-version', 'content-type', 'content-transfer-encoding',
] as const

export type PriorityHeader = (typeof PRIORITY_HEADERS)[number]

export function getHeaders(message: Pick<EmailMessage, 'headers'>, key: string): HeaderField[] {
  const lower = key.toLowerCase()
  return message.headers.filter(header => header.key === lower)
}

export function getHeader(message: Pick<EmailMessage, 'headers'>, key: string): HeaderField | undefined {
  const lower = key.toLowerCase()
  return message.headers.find(header => header.key === lower)
}
