import type { EmailFormat, ParseWarning } from '../models/email'
import { asciiAt, decodeUtf8OrLatin1, u16 } from './binary'
import { extensionOf } from './common'
import type { ByteSource, DetectionResult } from './types'

export const SNIFF_BYTES = 64 * 1024

export const CFB_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
/** CLSID {00020D0B-0000-0000-C000-000000000046} stored little-endian in the MSG root entry. */
const MSG_ROOT_CLSID = [0x0b, 0x0d, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46]

const FIELD_LINE = /^[!-9;-~]+[ \t]*:/
const COMMON_FIELDS = /^(received|from|to|subject|date|message-id|mime-version|return-path|delivered-to|authentication-results|dkim-signature|content-type|reply-to|x-[a-z0-9-]+)[ \t]*:/i

export interface FormatDetection extends DetectionResult {
  /** Advisory notes such as an extension that does not match the content. */
  warnings: ParseWarning[]
}

function startsWithBytes(head: Uint8Array, magic: number[], offset = 0): boolean {
  if (head.length < offset + magic.length) return false
  return magic.every((byte, index) => head[offset + index] === byte)
}

function containsUtf16(head: Uint8Array, text: string): boolean {
  const pattern = new Uint8Array(text.length * 2)
  for (let i = 0; i < text.length; i++) pattern[i * 2] = text.charCodeAt(i)
  outer: for (let i = 0; i + pattern.length <= head.length; i++) {
    for (let j = 0; j < pattern.length; j++) {
      if (head[i + j] !== pattern[j]) continue outer
    }
    return true
  }
  return false
}

function containsBytes(head: Uint8Array, pattern: number[]): boolean {
  outer: for (let i = 0; i + pattern.length <= head.length; i++) {
    for (let j = 0; j < pattern.length; j++) {
      if (head[i + j] !== pattern[j]) continue outer
    }
    return true
  }
  return false
}

export interface PstSignature {
  client: string
  version: number
  format: 'pst' | 'ost' | 'unknown'
  variant: 'ansi' | 'unicode' | 'unicode-4k' | 'unknown'
}

/** Reads the `!BDN` header signature, client magic (SM/SO/AB) and wVer. */
export function readPstSignature(head: Uint8Array): PstSignature | null {
  if (!asciiAt(head, 0, '!BDN') || head.length < 12) return null
  const client = String.fromCharCode(head[8], head[9])
  const version = u16(head, 10)
  const variant = version === 14 || version === 15 ? 'ansi'
    : version === 36 ? 'unicode-4k'
      : version >= 23 && version <= 37 ? 'unicode' : 'unknown'
  let format: PstSignature['format'] = 'unknown'
  if (client === 'SO') format = 'ost'
  else if (client === 'SM') format = version === 36 ? 'ost' : 'pst'
  return { client, version, format, variant }
}

export function sniffPst(head: Uint8Array): DetectionResult | null {
  const sig = readPstSignature(head)
  if (!sig) return null
  const versionText = sig.variant === 'ansi' ? `ANSI (32-bit) layout, wVer ${sig.version}`
    : sig.variant === 'unicode' ? `Unicode (64-bit) layout, wVer ${sig.version}`
      : sig.variant === 'unicode-4k' ? `Unicode 4 KiB-page layout (Outlook 2013+ offline cache), wVer ${sig.version}`
        : `unrecognised wVer ${sig.version}`
  if (sig.client === 'AB') {
    return { format: 'unknown', confidence: 'medium', reason: `NDB signature "!BDN" with client magic "AB": this is a Personal Address Book (.pab), not a mailbox.` }
  }
  if (sig.client === 'SO') {
    return { format: 'ost', confidence: sig.variant === 'unknown' ? 'medium' : 'high', reason: `NDB signature "!BDN" with client magic "SO" (offline storage table), ${versionText}.` }
  }
  if (sig.client === 'SM' && sig.version === 36) {
    return {
      format: 'ost', confidence: 'medium',
      reason: `NDB signature "!BDN" with client magic "SM" but wVer 36. The 4 KiB-page layout is normally only written by Outlook 2013+ for offline caches, so this is treated as OST; the magic suggests PST, so the classification is ambiguous.`,
    }
  }
  if (sig.client === 'SM') {
    return { format: 'pst', confidence: sig.variant === 'unknown' ? 'medium' : 'high', reason: `NDB signature "!BDN" with client magic "SM" (personal storage), ${versionText}.` }
  }
  return { format: 'pst', confidence: 'low', reason: `NDB signature "!BDN" found but the client magic "${sig.client}" is not recognised (${versionText}).` }
}

export function sniffMsg(head: Uint8Array): DetectionResult | null {
  if (!startsWithBytes(head, CFB_MAGIC)) return null
  const hasSubstg = containsUtf16(head, '__substg1.0_')
  const hasClsid = containsBytes(head, MSG_ROOT_CLSID)
  if (hasSubstg || hasClsid) {
    const evidence = [hasSubstg ? '"__substg1.0_" property streams' : '', hasClsid ? 'Outlook message root CLSID' : ''].filter(Boolean).join(' and ')
    return { format: 'msg', confidence: 'high', reason: `OLE compound-file signature D0 CF 11 E0 A1 B1 1A E1 with ${evidence}.` }
  }
  return {
    format: 'msg', confidence: 'low',
    reason: 'OLE compound-file signature D0 CF 11 E0 A1 B1 1A E1, but no Outlook message streams were found in the first 64 KiB. It may be another Office document (for example .doc or .xls) rather than an Outlook message.',
  }
}

function textLines(head: Uint8Array, maxLines = 40): string[] {
  let text = decodeUtf8OrLatin1(head.subarray(0, Math.min(head.length, 16 * 1024))).text
  text = text.replace(/^\uFEFF/, '').replace(/^(?:[ \t]*\r?\n)+/, '')
  return text.split(/\r\n|\n|\r/).slice(0, maxLines)
}

function looksBinary(head: Uint8Array): boolean {
  const sample = head.subarray(0, Math.min(head.length, 4096))
  let control = 0
  for (const byte of sample) {
    if (byte === 0) return true
    if (byte < 0x09 || (byte > 0x0d && byte < 0x20)) control++
  }
  return sample.length > 0 && control / sample.length > 0.05
}

export function sniffMbox(head: Uint8Array): DetectionResult | null {
  if (looksBinary(head)) return null
  const lines = textLines(head, 3)
  if (!lines[0]?.startsWith('From ')) return null
  const strict = /^From \S+ .*\d{4}/.test(lines[0])
  const nextIsHeader = lines[1] !== undefined && FIELD_LINE.test(lines[1])
  return {
    format: 'mbox',
    confidence: strict && nextIsHeader ? 'high' : 'medium',
    reason: `Starts with an mbox "From " envelope separator line${nextIsHeader ? ' followed by header fields' : ''}.`,
  }
}

export function sniffHeaders(head: Uint8Array, format: 'eml' | 'raw-headers' = 'eml'): DetectionResult | null {
  if (looksBinary(head)) return null
  const lines = textLines(head)
  if (!lines[0] || !FIELD_LINE.test(lines[0])) return null
  let fields = 0
  let common = 0
  for (const line of lines) {
    if (line === '') break
    if (/^[ \t]/.test(line)) continue
    if (FIELD_LINE.test(line)) {
      fields++
      if (COMMON_FIELDS.test(line)) common++
    }
  }
  if (fields === 0) return null
  return {
    format,
    confidence: common >= 2 ? 'high' : common === 1 ? 'medium' : 'low',
    reason: `Begins with ${fields} RFC 5322 header field line${fields === 1 ? '' : 's'}${common ? ` (${common} common email field${common === 1 ? '' : 's'})` : ''}.`,
  }
}

function describeUnknown(head: Uint8Array): string {
  if (head.length === 0) return 'The file is empty.'
  if (asciiAt(head, 0, '%PDF')) return 'The file is a PDF document, not an email.'
  if (startsWithBytes(head, [0x50, 0x4b, 0x03, 0x04])) return 'The file is a ZIP archive. Extract it first; MailTrace does not open archives.'
  if (asciiAt(head, 0, '{\\rtf')) return 'The file is an RTF document, not an email.'
  if (startsWithBytes(head, [0x78, 0x9f, 0x3e, 0x22])) return 'The file looks like a TNEF (winmail.dat) attachment, which is not supported.'
  const text = decodeUtf8OrLatin1(head.subarray(0, 2048)).text.trimStart().toLowerCase()
  if (text.startsWith('<!doctype html') || text.startsWith('<html')) return 'The file is an HTML document (for example a saved web page or rendered email), not raw email source.'
  if (looksBinary(head)) return 'The content is binary and does not match any supported signature (PST/OST "!BDN", OLE compound file, or text email).'
  return 'The content is text but does not start with an mbox "From " line or RFC 5322 header fields.'
}

const EXPECTED_EXTENSIONS: Record<EmailFormat, string[]> = {
  'raw-headers': ['.txt', '.eml'],
  eml: ['.eml', '.txt', '.mht', '.mime'],
  mbox: ['.mbox', '.mbx', '.mbs', ''],
  msg: ['.msg'],
  pst: ['.pst'],
  ost: ['.ost'],
  unknown: [],
}

/** Sniffs a header buffer (first bytes of a source). Content signatures win over extensions. */
export function detectFromHead(head: Uint8Array, filename?: string): FormatDetection {
  const result = sniffPst(head) ?? sniffMsg(head) ?? sniffMbox(head) ?? sniffHeaders(head)
    ?? { format: 'unknown' as const, confidence: 'high' as const, reason: describeUnknown(head) }
  const warnings: ParseWarning[] = []
  const extension = extensionOf(filename)
  if (filename && result.format !== 'unknown' && extension && !EXPECTED_EXTENSIONS[result.format].includes(extension)) {
    warnings.push({
      code: 'detect.extension-mismatch',
      severity: 'warning',
      message: `The file name ends in "${extension}" but the content is ${result.format.toUpperCase()}. MailTrace uses the content signature, not the extension.`,
    })
  }
  if (filename && result.format === 'unknown' && ['.eml', '.msg', '.mbox', '.pst', '.ost'].includes(extension)) {
    warnings.push({
      code: 'detect.extension-unverified',
      severity: 'warning',
      message: `The file name ends in "${extension}" but its content does not match that format.`,
    })
  }
  return { ...result, warnings }
}

/** Identifies the format of a source by content signature (first 64 KiB), not by extension. */
export async function detectFormat(source: ByteSource, filename?: string): Promise<FormatDetection> {
  const head = await source.read(0, Math.min(source.size, SNIFF_BYTES))
  return detectFromHead(head, filename ?? source.name)
}
