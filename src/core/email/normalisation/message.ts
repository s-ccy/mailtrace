import type {
  AttachmentMetadata, DateValue, EmailMessage, ExtractionCapabilities, HeaderField, MessageBody, MimePartInfo,
  ParseWarning, SourceInfo,
} from '../models/email'
import { parseAddressList } from './addresses'
import { stripComments } from './headers'

export function parseDate(raw: string | undefined): DateValue | undefined {
  if (raw === undefined) return undefined
  const cleaned = stripComments(raw)
  const time = Date.parse(cleaned)
  return Number.isFinite(time) ? { raw, iso: new Date(time).toISOString(), valid: true } : { raw, valid: false }
}

let counter = 0
export function createMessageId(): string {
  counter++
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  return `msg-${counter}-${random}`
}

export interface BuildMessageInput {
  rawHeaders: string
  headers: HeaderField[]
  source: SourceInfo
  warnings?: ParseWarning[]
  body?: MessageBody
  rawBody?: string
  mime?: MimePartInfo[]
  attachments?: AttachmentMetadata[]
  capabilities?: Partial<ExtractionCapabilities>
  extractedFields?: string[]
}

/** Builds the common EmailMessage representation and its normalised convenience values. */
export function buildMessage(input: BuildMessageInput): EmailMessage {
  const first = (key: string) => input.headers.find(header => header.key === key)
  const all = (key: string) => input.headers.filter(header => header.key === key)
  const addresses = (key: string) => all(key).flatMap(header => parseAddressList(header.value))
  const single = (key: string) => {
    const header = first(key)
    return header ? parseAddressList(header.value)[0] : undefined
  }

  const messageIdHeader = first('message-id')
  const messageId = messageIdHeader ? (/<[^<>]+>/.exec(messageIdHeader.value)?.[0] ?? messageIdHeader.value) : undefined
  const body = input.body ?? { available: false, truncated: false }
  const capabilities: ExtractionCapabilities = {
    headers: input.headers.length > 0,
    completeHeaders: false,
    body: body.available,
    rawBody: input.rawBody !== undefined,
    attachments: (input.attachments?.length ?? 0) > 0,
    mime: (input.mime?.length ?? 0) > 0,
    ...input.capabilities,
  }

  return {
    id: createMessageId(),
    source: input.source,
    rawHeaders: input.rawHeaders,
    headers: input.headers,
    messageId,
    subject: first('subject')?.decoded,
    date: parseDate(first('date')?.value),
    from: addresses('from'),
    sender: single('sender'),
    replyTo: addresses('reply-to'),
    returnPath: single('return-path'),
    to: addresses('to'),
    cc: addresses('cc'),
    bcc: addresses('bcc'),
    body,
    rawBody: input.rawBody,
    mime: input.mime ?? [],
    attachments: input.attachments ?? [],
    warnings: input.warnings ?? [],
    capabilities,
    extractedFields: input.extractedFields ?? ['headers'],
  }
}
