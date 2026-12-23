import { decodeWords } from 'postal-mime'
import type { HeaderField, ParseWarning } from '../models/email'

/** Fields whose values may contain RFC 2047 encoded-words in phrases or unstructured text. */
const ENCODED_WORD_FIELDS = new Set([
  'subject', 'from', 'sender', 'reply-to', 'to', 'cc', 'bcc', 'comments', 'keywords',
  'resent-from', 'resent-sender', 'resent-to', 'resent-cc', 'resent-bcc', 'thread-topic',
])

/** RFC 5322 section 3.6: fields that must not occur more than once. */
export const SINGLETON_FIELDS = new Set([
  'from', 'sender', 'reply-to', 'to', 'cc', 'bcc', 'date', 'subject', 'message-id', 'in-reply-to', 'references',
])

const FIELD_NAME = /^([!-9;-~]+)([ \t]*):/

export interface HeaderBlockResult {
  /** Header block as supplied, after removing leading blank lines and BOM. */
  rawHeaders: string
  headers: HeaderField[]
  warnings: ParseWarning[]
  /** Text following the blank line that terminates the header block, if any. */
  remainder?: string
  /** True when every line had common leading indentation that was removed. */
  dedented: boolean
}

export function unfold(value: string): string {
  return value.replace(/\r\n[ \t]+|\n[ \t]+|\r[ \t]+/g, ' ')
}

export function safeDecodeWords(value: string): string {
  try {
    return decodeWords(value)
  } catch {
    return value
  }
}

/** Removes RFC 5322 comments (supporting nesting and quoted-pairs) outside quoted strings. */
export function stripComments(value: string): string {
  let output = ''
  let depth = 0
  let quoted = false
  for (let i = 0; i < value.length; i++) {
    const char = value[i]
    if (char === '\\' && (quoted || depth > 0)) {
      if (depth === 0) output += char + (value[i + 1] ?? '')
      i++
      continue
    }
    if (depth === 0 && char === '"') quoted = !quoted
    if (!quoted) {
      if (char === '(') {
        depth++
        continue
      }
      if (char === ')' && depth > 0) {
        depth--
        if (depth === 0) output += ' '
        continue
      }
    }
    if (depth === 0) output += char
  }
  return output.replace(/[ \t]{2,}/g, ' ').trim()
}

function removeCommonIndent(lines: string[]): { lines: string[]; dedented: boolean } {
  const nonEmpty = lines.filter(line => line.trim() !== '')
  if (nonEmpty.length < 2) return { lines, dedented: false }
  const indents = nonEmpty.map(line => /^[ \t]*/.exec(line)?.[0].length ?? 0)
  const firstHeaderLike = nonEmpty.find(line => FIELD_NAME.test(line.trimStart()))
  const min = Math.min(...indents)
  if (min === 0 || !firstHeaderLike) return { lines, dedented: false }
  return { lines: lines.map(line => line.slice(Math.min(min, /^[ \t]*/.exec(line)?.[0].length ?? 0))), dedented: true }
}

/**
 * Parses an RFC 5322 header block. Preserves original order, raw text and repeated
 * fields; unfolds values; flags malformed lines instead of silently discarding them.
 * Parsing stops at the first empty line; following text is returned as `remainder`.
 */
export function parseHeaderBlock(input: string, maxHeaderBytes = 512 * 1024): HeaderBlockResult {
  const warnings: ParseWarning[] = []
  let text = input.replace(/^\uFEFF/, '')
  // Leading blank lines commonly appear in pasted text.
  text = text.replace(/^(?:[ \t]*(?:\r\n|\n|\r))+/, '')

  const physical = text.split(/\r\n|\n|\r/)
  const eols = text.match(/\r\n|\n|\r/g) ?? []
  // The header block ends at the first empty line (RFC 5322 section 2.1).
  const blank = physical.findIndex(line => line === '')
  const headerLines = blank === -1 ? physical : physical.slice(0, blank)

  const { lines, dedented } = removeCommonIndent(headerLines)
  if (dedented) {
    warnings.push({ code: 'header.dedented', severity: 'info', message: 'Common leading indentation was removed from the pasted header lines.' })
  }

  const blockLength = headerLines.reduce((total, line, index) => total + line.length + (eols[index]?.length ?? 0), 0)
  if (blockLength > maxHeaderBytes) {
    throw new RangeError(`The header block is ${Math.ceil(blockLength / 1024)} KiB, which exceeds the ${Math.floor(maxHeaderBytes / 1024)} KiB header limit.`)
  }
  const rawHeaders = headerLines.map((line, index) => line + (index < headerLines.length - 1 ? eols[index] ?? '\r\n' : '')).join('')

  const headers: HeaderField[] = []
  let current: { name: string; rawLines: string[]; line: number; anomalies: string[] } | undefined
  let malformed = 0

  const finish = () => {
    if (!current) return
    const raw = current.rawLines.join('\r\n')
    const colon = raw.indexOf(':')
    const rawValue = raw.slice(colon + 1)
    const value = unfold(rawValue).trim()
    const key = current.name.toLowerCase()
    const decoded = ENCODED_WORD_FIELDS.has(key) ? safeDecodeWords(value) : value
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(rawValue)) {
      current.anomalies.push('Contains control characters.')
    } else if (/[^\t\r\n\x20-\x7e]/.test(rawValue)) {
      current.anomalies.push('Contains non-ASCII characters (valid only for RFC 6532 internationalised email).')
    }
    if (value === '') current.anomalies.push('Empty field value.')
    headers.push({
      name: current.name, key, raw, value, decoded, index: headers.length, line: current.line, anomalies: current.anomalies,
    })
    current = undefined
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^[ \t]/.test(line)) {
      if (current) {
        current.rawLines.push(line)
      } else {
        malformed++
        if (malformed <= 25) {
          warnings.push({ code: 'header.orphan-continuation', severity: 'warning', message: `Line ${i + 1} is a folded continuation without a preceding header field and was ignored.` })
        }
      }
      continue
    }
    const match = FIELD_NAME.exec(line)
    if (match) {
      finish()
      const anomalies: string[] = []
      if (match[2]) anomalies.push('Whitespace before the colon (obsolete RFC 5322 syntax).')
      current = { name: match[1], rawLines: [line], line: i + 1, anomalies }
      continue
    }
    malformed++
    if (malformed <= 25) {
      const preview = line.length > 60 ? `${line.slice(0, 60)}…` : line
      warnings.push({ code: 'header.malformed-line', severity: 'warning', message: `Line ${i + 1} is not a valid header field ("${preview}") and was ignored.` })
    }
  }
  finish()
  if (malformed > 25) {
    warnings.push({ code: 'header.malformed-line', severity: 'warning', message: `${malformed - 25} further malformed lines were ignored.` })
  }

  const remainder = blank === -1 ? undefined : physical.slice(blank + 1).join('\n')
  return { rawHeaders, headers, warnings, remainder, dedented }
}
