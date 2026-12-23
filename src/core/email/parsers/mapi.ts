import type { AttachmentMetadata, EmailMessage, HeaderField, MessageBody, ParseWarning, SourceInfo } from '../models/email'
import { parseHeaderBlock } from '../normalisation/headers'
import { buildMessage } from '../normalisation/message'
import { decodeCodepage, decodeUtf16le, filetimeToIso, u16, u32 } from './binary'
import { attachmentWarnings } from './eml'
import type { LimitNotice } from './eml'
import type { ResourceLimits } from './types'

/** MAPI property types used by MailTrace (MS-OXCDATA 2.11.1). */
export const PT = {
  SHORT: 0x0002,
  LONG: 0x0003,
  FLOAT: 0x0004,
  DOUBLE: 0x0005,
  CURRENCY: 0x0006,
  APPTIME: 0x0007,
  ERROR: 0x000a,
  BOOLEAN: 0x000b,
  OBJECT: 0x000d,
  LONGLONG: 0x0014,
  STRING8: 0x001e,
  UNICODE: 0x001f,
  SYSTIME: 0x0040,
  CLSID: 0x0048,
  BINARY: 0x0102,
} as const

/** Property identifiers (MS-OXPROPS). */
export const PID = {
  MESSAGE_CLASS: 0x001a,
  SUBJECT: 0x0037,
  CLIENT_SUBMIT_TIME: 0x0039,
  SENT_REPRESENTING_NAME: 0x0042,
  SENT_REPRESENTING_ADDRTYPE: 0x0064,
  SENT_REPRESENTING_EMAIL: 0x0065,
  TRANSPORT_MESSAGE_HEADERS: 0x007d,
  SENDER_NAME: 0x0c1a,
  SENDER_ADDRTYPE: 0x0c1e,
  SENDER_EMAIL: 0x0c1f,
  RECIPIENT_TYPE: 0x0c15,
  DISPLAY_CC: 0x0e03,
  DISPLAY_TO: 0x0e04,
  MESSAGE_DELIVERY_TIME: 0x0e06,
  ATTACH_SIZE: 0x0e20,
  BODY: 0x1000,
  RTF_COMPRESSED: 0x1009,
  HTML: 0x1013,
  INTERNET_MESSAGE_ID: 0x1035,
  DISPLAY_NAME: 0x3001,
  ADDRTYPE: 0x3002,
  EMAIL_ADDRESS: 0x3003,
  ATTACH_DATA: 0x3701,
  ATTACH_FILENAME: 0x3704,
  ATTACH_METHOD: 0x3705,
  ATTACH_LONG_FILENAME: 0x3707,
  ATTACH_MIME_TAG: 0x370e,
  ATTACH_CONTENT_ID: 0x3712,
  SMTP_ADDRESS: 0x39fe,
  INTERNET_CPID: 0x3fde,
  MESSAGE_CODEPAGE: 0x3ffd,
  SENDER_SMTP_ADDRESS: 0x5d01,
  SENT_REPRESENTING_SMTP_ADDRESS: 0x5d02,
  ATTACHMENT_HIDDEN: 0x7ffe,
} as const

export interface MapiValue {
  type: number
  /** Raw value bytes: little-endian fixed value, or the full variable-length content. */
  data: Uint8Array
}

/** Lazily readable set of MAPI properties (an MSG storage or a PST property context). */
export interface PropertySource {
  has(id: number): boolean
  read(id: number): Promise<MapiValue | undefined>
  /** Byte size of a variable-length value without reading it, where cheaply known. */
  sizeOf?(id: number): number | undefined
}

export interface MapiMessageInput {
  props: PropertySource
  recipients: () => Promise<PropertySource[]>
  attachments: () => Promise<PropertySource[]>
  source: SourceInfo
  limits: ResourceLimits
  /** 'MSG', 'PST' or 'OST' for user-facing messages. */
  containerLabel: string
  extraWarnings?: ParseWarning[]
}

export interface MapiMessageResult {
  message: EmailMessage
  limits: LimitNotice[]
}

export async function readString(props: PropertySource, id: number, codepage?: number): Promise<string | undefined> {
  const value = await props.read(id)
  if (!value) return undefined
  if (value.type === PT.UNICODE) return decodeUtf16le(value.data)
  if (value.type === PT.STRING8 || value.type === PT.BINARY) {
    const end = value.type === PT.STRING8 ? value.data.indexOf(0) : -1
    return decodeCodepage(end === -1 ? value.data : value.data.subarray(0, end), codepage)
  }
  return undefined
}

export async function readInt(props: PropertySource, id: number): Promise<number | undefined> {
  const value = await props.read(id)
  if (!value || value.data.length < 2) return undefined
  if (value.type === PT.SHORT) return u16(value.data, 0)
  if ((value.type === PT.LONG || value.type === PT.BOOLEAN || value.type === PT.ERROR) && value.data.length >= 4) return u32(value.data, 0)
  if (value.type === PT.BOOLEAN) return value.data[0]
  return undefined
}

export async function readTime(props: PropertySource, id: number): Promise<string | undefined> {
  const value = await props.read(id)
  if (!value || value.type !== PT.SYSTIME || value.data.length < 8) return undefined
  return filetimeToIso(value.data, 0)
}

const SYNTH_NOTE = 'Synthesised by MailTrace from stored message properties; this is not an original header field.'

function quoteDisplayName(name: string): string {
  const clean = name.replace(/[\r\n]+/g, ' ').trim()
  if (!clean) return ''
  if (/^[\w !#$%&'*+\-/=?^`{|}~.]+$/.test(clean) && !clean.includes('.')) return clean
  return `"${clean.replace(/(["\\])/g, '\\$1')}"`
}

function formatMailbox(name: string | undefined, address: string | undefined): string | undefined {
  const display = quoteDisplayName(name ?? '')
  const addr = address?.trim()
  if (addr && /^[^\s@<>]+@[^\s@<>]+$/.test(addr)) return display ? `${display} <${addr}>` : addr
  return display ? `${display} :;` : undefined
}

function rfc5322Date(iso: string): string {
  return new Date(iso).toUTCString().replace(/GMT$/, '+0000')
}

/** Resolves a display name and SMTP address for a sender, representative or recipient. */
async function resolveAddress(props: PropertySource, ids: { name: number; addrType: number; email: number; smtp: number }, codepage: number | undefined, notes: string[]): Promise<{ name?: string; address?: string }> {
  const name = await readString(props, ids.name, codepage)
  const smtp = await readString(props, ids.smtp, codepage)
  if (smtp && smtp.includes('@')) return { name, address: smtp }
  const addrType = (await readString(props, ids.addrType, codepage))?.toUpperCase()
  const email = await readString(props, ids.email, codepage)
  if (email && (addrType === 'SMTP' || addrType === undefined) && email.includes('@')) return { name, address: email }
  if (email && addrType === 'EX') notes.push(`An Exchange (X.500) address was stored instead of an SMTP address for "${name ?? email}"; the internet address is unknown.`)
  return { name }
}

async function synthesiseHeaders(input: MapiMessageInput, codepage: number | undefined, notes: string[]): Promise<{ text: string; fields: string[] }> {
  const { props } = input
  const lines: string[] = []
  const fields: string[] = []
  const add = (name: string, value: string | undefined) => {
    if (value === undefined || value === '') return
    lines.push(`${name}: ${value.replace(/[\r\n]+/g, ' ')}`)
    fields.push(name)
  }
  const representing = await resolveAddress(props, { name: PID.SENT_REPRESENTING_NAME, addrType: PID.SENT_REPRESENTING_ADDRTYPE, email: PID.SENT_REPRESENTING_EMAIL, smtp: PID.SENT_REPRESENTING_SMTP_ADDRESS }, codepage, notes)
  const sender = await resolveAddress(props, { name: PID.SENDER_NAME, addrType: PID.SENDER_ADDRTYPE, email: PID.SENDER_EMAIL, smtp: PID.SENDER_SMTP_ADDRESS }, codepage, notes)
  const sameAsSender = !representing.address && !!sender.address && (!representing.name || representing.name === sender.name)
  const from = (representing.name || representing.address) && !sameAsSender ? representing : sender
  add('From', formatMailbox(from.name, from.address))
  if (from !== sender && (sender.address || sender.name) && (sender.address ?? '').toLowerCase() !== (from.address ?? '').toLowerCase()) {
    add('Sender', formatMailbox(sender.name, sender.address))
  }

  const recipients = await input.recipients()
  const grouped: Record<number, string[]> = { 1: [], 2: [], 3: [] }
  for (const recipient of recipients) {
    const type = (await readInt(recipient, PID.RECIPIENT_TYPE)) ?? 1
    const resolved = await resolveAddress(recipient, { name: PID.DISPLAY_NAME, addrType: PID.ADDRTYPE, email: PID.EMAIL_ADDRESS, smtp: PID.SMTP_ADDRESS }, codepage, notes)
    const mailbox = formatMailbox(resolved.name, resolved.address)
    if (mailbox) (grouped[type & 0x0f] ?? grouped[1]).push(mailbox)
  }
  if (recipients.length > 0) {
    add('To', grouped[1].join(', '))
    add('Cc', grouped[2].join(', '))
    add('Bcc', grouped[3].join(', '))
  } else {
    const displayTo = await readString(props, PID.DISPLAY_TO, codepage)
    const displayCc = await readString(props, PID.DISPLAY_CC, codepage)
    const names = (value: string | undefined) => value?.split(';').map(part => formatMailbox(part, undefined)).filter(Boolean).join(', ')
    add('To', names(displayTo))
    add('Cc', names(displayCc))
    if (displayTo || displayCc) notes.push('Recipients are known by display name only; their addresses were not stored.')
  }

  const subject = await readString(props, PID.SUBJECT, codepage)
  add('Subject', subject?.replace(/^\u0001./, ''))
  const date = (await readTime(props, PID.CLIENT_SUBMIT_TIME)) ?? (await readTime(props, PID.MESSAGE_DELIVERY_TIME))
  if (date) add('Date', rfc5322Date(date))
  add('Message-ID', await readString(props, PID.INTERNET_MESSAGE_ID, codepage))
  add('X-MailTrace-Message-Class', await readString(props, PID.MESSAGE_CLASS, codepage))
  return { text: lines.join('\r\n'), fields }
}

/** Builds an EmailMessage from MAPI properties shared by the MSG and PST/OST adapters. */
export async function buildMapiMessage(input: MapiMessageInput): Promise<MapiMessageResult> {
  const { props, limits, containerLabel } = input
  const notices: LimitNotice[] = []
  const warnings: ParseWarning[] = [...(input.extraWarnings ?? [])]
  const extracted: string[] = []
  const codepage = (await readInt(props, PID.INTERNET_CPID)) ?? (await readInt(props, PID.MESSAGE_CODEPAGE))

  let headers: HeaderField[]
  let rawHeaders: string
  let completeHeaders = false
  const transport = await readString(props, PID.TRANSPORT_MESSAGE_HEADERS, codepage)
  if (transport && transport.trim()) {
    const block = parseHeaderBlock(transport.replace(/\0+$/, ''), limits.maxHeaderBytes)
    headers = block.headers
    rawHeaders = block.rawHeaders
    warnings.push(...block.warnings)
    completeHeaders = headers.length > 0
    extracted.push('headers', 'rawHeaders')
    warnings.push({
      code: 'mapi.transport-headers',
      severity: 'info',
      message: `Headers come from the transport headers stored in the ${containerLabel} file. Outlook may have re-encoded them, and the original body bytes are not stored, so DKIM body hashes cannot be verified.`,
    })
  } else {
    const notes: string[] = []
    const synthesised = await synthesiseHeaders(input, codepage, notes)
    const block = parseHeaderBlock(synthesised.text, limits.maxHeaderBytes)
    headers = block.headers.map(header => ({ ...header, anomalies: [...header.anomalies, SYNTH_NOTE] }))
    rawHeaders = block.rawHeaders
    if (headers.length > 0) extracted.push('headers')
    warnings.push({
      code: 'mapi.no-transport-headers',
      severity: 'warning',
      message: `This ${containerLabel} message has no stored internet headers (PR_TRANSPORT_MESSAGE_HEADERS). MailTrace rebuilt ${synthesised.fields.length > 0 ? synthesised.fields.join(', ') : 'no'} fields from message properties. Received, SPF, DKIM, DMARC and ARC information is not available, so authentication and routing analysis is limited. Messages composed or saved locally (drafts, sent items) often lack these headers.`,
    })
    notes.forEach(note => warnings.push({ code: 'mapi.address', severity: 'info', message: note }))
  }

  const messageClass = await readString(props, PID.MESSAGE_CLASS, codepage)
  if (messageClass && !/^IPM\.Note$/i.test(messageClass)) {
    const encrypted = /SMIME|Microsoft\.Rpmsg|PGP/i.test(messageClass)
    warnings.push({
      code: encrypted ? 'mapi.protected-content' : 'mapi.message-class',
      severity: encrypted ? 'warning' : 'info',
      message: encrypted
        ? `The message class is ${messageClass}: the content is signed, encrypted or rights-protected and is not decrypted by MailTrace.`
        : `The message class is ${messageClass}, not a standard email (IPM.Note); some fields may be missing.`,
    })
  }

  const body: MessageBody = { available: false, truncated: false }
  const clip = (value: string | undefined, label: string) => {
    if (value === undefined || value === '') return undefined
    if (value.length <= limits.maxBodyChars) return value
    body.truncated = true
    notices.push({ limit: 'maxBodyChars', message: `The ${label} body is ${value.length.toLocaleString('en-GB')} characters; only the first ${limits.maxBodyChars.toLocaleString('en-GB')} were kept.` })
    return value.slice(0, limits.maxBodyChars)
  }
  body.text = clip(await readString(props, PID.BODY, codepage), 'plain-text')
  body.html = clip(await readString(props, PID.HTML, codepage), 'HTML')
  body.available = Boolean(body.text || body.html)
  if (body.text) extracted.push('bodyText')
  if (body.html) extracted.push('bodyHtml')
  if (!body.available && props.has(PID.RTF_COMPRESSED)) {
    warnings.push({ code: 'mapi.rtf-only', severity: 'warning', message: 'The body is stored only as compressed RTF, which MailTrace does not decode. Body and URL checks are unavailable for this message.' })
  }

  const attachments: AttachmentMetadata[] = []
  const attachmentSources = await input.attachments()
  for (const attachment of attachmentSources) {
    if (attachments.length >= limits.maxAttachments) {
      notices.push({ limit: 'maxAttachments', message: `The message has more than ${limits.maxAttachments} attachments; metadata for only the first ${limits.maxAttachments} was kept.` })
      break
    }
    const filename = (await readString(attachment, PID.ATTACH_LONG_FILENAME, codepage)) ?? (await readString(attachment, PID.ATTACH_FILENAME, codepage)) ?? (await readString(attachment, PID.DISPLAY_NAME, codepage)) ?? ''
    const method = await readInt(attachment, PID.ATTACH_METHOD)
    const dataSize = attachment.sizeOf?.(PID.ATTACH_DATA)
    const size = dataSize ?? (await readInt(attachment, PID.ATTACH_SIZE)) ?? -1
    const extra = attachmentWarnings(filename)
    if (method === 5) extra.push('Embedded message: listed only, not analysed separately.')
    if (method === 6) extra.push('Embedded OLE object.')
    if (method === 2 || method === 4) extra.push('Linked attachment: the file is referenced by path, not stored in the message.')
    if ((await readInt(attachment, PID.ATTACHMENT_HIDDEN)) === 1) extra.push('Hidden attachment (typically an inline image).')
    attachments.push({
      filename: filename || '(unnamed)',
      mimeType: (await readString(attachment, PID.ATTACH_MIME_TAG, codepage)) ?? (method === 5 ? 'message/rfc822' : 'application/octet-stream'),
      size,
      contentId: await readString(attachment, PID.ATTACH_CONTENT_ID, codepage),
      warnings: extra,
    })
  }
  if (attachments.length > 0) extracted.push('attachments')

  const message = buildMessage({
    rawHeaders,
    headers,
    source: input.source,
    warnings: [...warnings, ...notices.map(notice => ({ code: `limit.${notice.limit}`, severity: 'warning' as const, message: notice.message }))],
    body,
    attachments,
    capabilities: { completeHeaders, rawBody: false, mime: false, attachments: attachmentSources.length > 0 },
    extractedFields: extracted,
  })
  return { message, limits: notices }
}
