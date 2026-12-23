import PostalMime from 'postal-mime'
import type { AttachmentMetadata, EmailMessage, MessageBody, ParseWarning, SourceInfo } from '../models/email'
import { parseHeaderBlock } from '../normalisation/headers'
import { buildMessage } from '../normalisation/message'
import { decodeUtf8OrLatin1, latin1 } from './binary'
import { OutcomeBuilder, formatBytes, throwIfAborted } from './common'
import { sniffHeaders } from './detect'
import { scanMimeTree } from './mime'
import type { ByteSource, EmailParserAdapter, ParseOptions, ParseOutcome, ParserCapabilities, ResourceLimits, ValidationResult } from './types'
import { LimitError, ParseError } from './types'

export interface LimitNotice {
  limit: keyof ResourceLimits
  message: string
}

export interface EmlParseResult {
  message: EmailMessage
  limits: LimitNotice[]
}

/** Locates the header/body separator: returns header end and body start offsets in bytes. */
export function findHeaderEnd(bytes: Uint8Array): { headerStart: number; headerEnd: number; bodyStart: number } | null {
  let start = 0
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3
  // Skip leading blank lines, which parseHeaderBlock also ignores.
  for (;;) {
    if (bytes[start] === 0x0a) start += 1
    else if (bytes[start] === 0x0d && bytes[start + 1] === 0x0a) start += 2
    else break
  }
  let lineStart = start
  while (lineStart < bytes.length) {
    let lineEnd = bytes.indexOf(0x0a, lineStart)
    if (lineEnd === -1) return null
    const contentEnd = lineEnd > lineStart && bytes[lineEnd - 1] === 0x0d ? lineEnd - 1 : lineEnd
    if (contentEnd === lineStart) return { headerStart: start, headerEnd: lineStart, bodyStart: lineEnd + 1 }
    lineEnd++
    lineStart = lineEnd
  }
  return null
}

const RISKY_EXTENSIONS = /\.(exe|scr|com|pif|bat|cmd|js|jse|vbs|vbe|wsf|hta|msi|lnk|iso|img|ps1|jar|docm|xlsm|pptm|html?|svg)$/i

export function attachmentWarnings(filename: string): string[] {
  const warnings: string[] = []
  if (RISKY_EXTENSIONS.test(filename)) warnings.push('File type can run code or display active content if opened.')
  if (/\.[a-z0-9]{2,4}\.[a-z0-9]{2,4}$/i.test(filename)) warnings.push('Double file extension.')
  return warnings
}

export interface EmlContext {
  source: SourceInfo
  limits: ResourceLimits
  signal?: AbortSignal
  extraWarnings?: ParseWarning[]
}

/**
 * Parses a single RFC 5322 message from bytes. Headers come from our own parser on the
 * original header block (order and raw text preserved); postal-mime supplies body text,
 * HTML and attachment metadata; the raw body bytes are kept for DKIM body hashing.
 */
export async function parseEmlBytes(bytes: Uint8Array, context: EmlContext): Promise<EmlParseResult> {
  const { limits } = context
  const notices: LimitNotice[] = []
  const warnings: ParseWarning[] = [...(context.extraWarnings ?? [])]
  if (bytes.length > limits.maxMessageBytes) {
    throw new LimitError('maxMessageBytes', `The message is ${formatBytes(bytes.length)}, which exceeds the ${formatBytes(limits.maxMessageBytes)} per-message limit. Nothing was analysed; raise the limit in settings or analyse the headers only by pasting them.`)
  }
  const split = findHeaderEnd(bytes)
  const headerBytes = split ? bytes.subarray(split.headerStart, split.headerEnd) : bytes
  if (headerBytes.length > limits.maxHeaderBytes) {
    throw new LimitError('maxHeaderBytes', `The header block is ${formatBytes(headerBytes.length)}, which exceeds the ${formatBytes(limits.maxHeaderBytes)} header limit.`)
  }
  const decodedHeaders = decodeUtf8OrLatin1(headerBytes)
  if (decodedHeaders.encoding === 'latin1') {
    warnings.push({ code: 'eml.header-8bit', severity: 'warning', message: 'The header block contains 8-bit bytes that are not valid UTF-8; they were interpreted as Latin-1.' })
  }
  const block = parseHeaderBlock(decodedHeaders.text, limits.maxHeaderBytes)
  warnings.push(...block.warnings)
  if (block.headers.length === 0) {
    throw new ParseError('eml.no-headers', 'No RFC 5322 header fields were found at the start of the message.')
  }
  const rawBody = split ? latin1(bytes.subarray(split.bodyStart)) : undefined
  if (!split) {
    warnings.push({ code: 'eml.no-body-separator', severity: 'info', message: 'No blank line separates the headers from a body, so the file contains headers only. Body, attachments and DKIM body-hash checks are unavailable.' })
  }
  throwIfAborted(context.signal)

  const body: MessageBody = { available: false, truncated: false }
  const attachments: AttachmentMetadata[] = []
  const extracted = ['headers', 'rawHeaders']
  const { parts: mime, problems } = scanMimeTree(block.headers, rawBody ?? '', { maxParts: 1000, maxDepth: 30 })
  problems.forEach(problem => warnings.push({ code: 'mime.structure', severity: 'warning', message: problem }))
  if (mime.length > 0) extracted.push('mime')

  if (split) {
    extracted.push('rawBody')
    try {
      const email = await PostalMime.parse(bytes, { attachmentEncoding: 'arraybuffer', maxNestingDepth: 64, maxPartCount: 2000, rfc822Attachments: true })
      throwIfAborted(context.signal)
      const clip = (value: string | undefined, label: string) => {
        if (value === undefined) return undefined
        if (value.length <= limits.maxBodyChars) return value
        body.truncated = true
        notices.push({ limit: 'maxBodyChars', message: `The ${label} body is ${value.length.toLocaleString('en-GB')} characters; only the first ${limits.maxBodyChars.toLocaleString('en-GB')} were kept. URLs and content checks after that point were not performed.` })
        return value.slice(0, limits.maxBodyChars)
      }
      body.text = clip(email.text, 'plain-text')
      body.html = clip(email.html, 'HTML')
      body.available = Boolean(body.text || body.html)
      if (body.text) extracted.push('bodyText')
      if (body.html) extracted.push('bodyHtml')
      const used = new Set<number>()
      for (const attachment of email.attachments) {
        if (attachments.length >= limits.maxAttachments) {
          notices.push({ limit: 'maxAttachments', message: `The message has ${email.attachments.length} attachments; metadata for only the first ${limits.maxAttachments} was kept.` })
          break
        }
        const filename = attachment.filename ?? ''
        const content = attachment.content
        const size = typeof content === 'string' ? content.length : content.byteLength
        const partIndex = mime.findIndex((part, index) => !used.has(index) && part.path !== 'root' && part.contentType === attachment.mimeType && (part.filename ?? '') === filename)
        if (partIndex !== -1) used.add(partIndex)
        attachments.push({
          filename: filename || '(unnamed)',
          mimeType: attachment.mimeType,
          size,
          disposition: attachment.disposition ?? undefined,
          contentId: attachment.contentId,
          partPath: partIndex === -1 ? undefined : mime[partIndex].path,
          warnings: attachmentWarnings(filename),
        })
      }
      if (attachments.length > 0) extracted.push('attachments')
    } catch (error) {
      if (error instanceof ParseError) throw error
      warnings.push({ code: 'eml.mime-failed', severity: 'warning', message: `The MIME body could not be decoded (${error instanceof Error ? error.message : String(error)}). Headers are still available for analysis.` })
    }
  }

  const message = buildMessage({
    rawHeaders: block.rawHeaders,
    headers: block.headers,
    source: context.source,
    warnings: [...warnings, ...notices.map(notice => ({ code: `limit.${notice.limit}`, severity: 'warning' as const, message: notice.message }))],
    body,
    rawBody,
    mime,
    attachments,
    capabilities: { completeHeaders: true, rawBody: rawBody !== undefined },
    extractedFields: extracted,
  })
  return { message, limits: notices }
}

export const EML_CAPABILITIES: ParserCapabilities = {
  format: 'eml',
  label: 'EML (RFC 5322 / MIME message)',
  extensions: ['.eml'],
  supportLevel: 'full',
  extracts: [
    'Complete original header block with order, folding and repeated fields preserved',
    'MIME structure (content types, charsets, transfer encodings, dispositions)',
    'Plain-text and HTML body (HTML is shown as inert text only)',
    'Attachment metadata (name, type, decoded size); content is never opened',
    'Original body bytes for DKIM body-hash verification',
  ],
  limitations: [
    'S/MIME and PGP encrypted content is not decrypted.',
    'TNEF (winmail.dat) attachments are listed but not unpacked.',
    'Attached message/rfc822 emails are listed as attachments, not analysed separately.',
    'Header bytes that are not valid UTF-8 are interpreted as Latin-1.',
    'Body text beyond the configured character limit is truncated with a warning.',
  ],
  dkimVerifiable: true,
}

export async function readAll(source: ByteSource, maxBytes: number, label: string): Promise<Uint8Array> {
  if (source.size > maxBytes) {
    throw new LimitError('maxMessageBytes', `The ${label} is ${formatBytes(source.size)}, which exceeds the ${formatBytes(maxBytes)} per-message limit. Raise the limit in settings or analyse the headers only.`)
  }
  return source.read(0, source.size)
}

export const emlAdapter: EmailParserAdapter = {
  format: 'eml',
  capabilities: EML_CAPABILITIES,
  sniff: head => sniffHeaders(head, 'eml'),
  async validate(source: ByteSource): Promise<ValidationResult> {
    const head = await source.read(0, Math.min(source.size, 64 * 1024))
    return sniffHeaders(head) ? { valid: true, problems: [] } : { valid: false, problems: ['The file does not start with RFC 5322 header fields.'] }
  },
  async parse(source: ByteSource, options: ParseOptions): Promise<ParseOutcome> {
    const head = await source.read(0, Math.min(source.size, 64 * 1024))
    const detection = sniffHeaders(head, 'eml') ?? { format: 'eml' as const, confidence: 'low' as const, reason: 'Parsed as EML on request.' }
    const builder = new OutcomeBuilder('eml', detection)
    try {
      options.onProgress?.({ stage: 'Reading message' })
      const bytes = await readAll(source, options.limits.maxMessageBytes, 'message')
      options.onProgress?.({ stage: 'Parsing headers and MIME structure' })
      const result = await parseEmlBytes(bytes, {
        source: { kind: 'file', format: 'eml', filename: options.filename ?? source.name, size: source.size },
        limits: options.limits,
        signal: options.signal,
      })
      result.limits.forEach(notice => builder.limit(notice.limit, notice.message))
      builder.addMessage(result.message)
      builder.entries = [{ position: 0, messageIndex: 0, status: 'ok', subject: result.message.subject, from: result.message.from[0]?.address, date: result.message.date?.iso }]
    } catch (error) {
      builder.fail(error)
    }
    return builder.build()
  },
}
