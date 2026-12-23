import type { MailAddress } from '../models/email'
import { safeDecodeWords } from './headers'

interface Segment {
  text: string
  group?: string
}

/** Splits an address-list into mailbox texts, honouring quotes, comments, angle brackets and groups. */
function splitAddressList(input: string): Segment[] {
  const segments: Segment[] = []
  let buffer = ''
  let quoted = false
  let depth = 0
  let angle = false
  let group: string | undefined

  const flush = () => {
    if (buffer.trim()) segments.push({ text: buffer.trim(), group })
    buffer = ''
  }

  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (char === '\\' && (quoted || depth > 0)) {
      buffer += char + (input[i + 1] ?? '')
      i++
      continue
    }
    if (depth === 0 && char === '"') quoted = !quoted
    else if (!quoted && char === '(') depth++
    else if (!quoted && char === ')' && depth > 0) depth--
    else if (!quoted && depth === 0 && char === '<') angle = true
    else if (!quoted && depth === 0 && char === '>') angle = false
    else if (!quoted && depth === 0 && !angle) {
      if (char === ',') {
        flush()
        continue
      }
      if (char === ':' && group === undefined) {
        group = safeDecodeWords(unquote(buffer.trim()))
        buffer = ''
        continue
      }
      if (char === ';' && group !== undefined) {
        flush()
        group = undefined
        continue
      }
    }
    buffer += char
  }
  flush()
  return segments
}

function unquote(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\(.)/g, '$1')
  }
  return trimmed
}

function extractComments(value: string): { text: string; comments: string[] } {
  const comments: string[] = []
  let text = ''
  let depth = 0
  let quoted = false
  let comment = ''
  for (let i = 0; i < value.length; i++) {
    const char = value[i]
    if (char === '\\') {
      const pair = char + (value[i + 1] ?? '')
      if (depth > 0) comment += value[i + 1] ?? ''
      else text += pair
      i++
      continue
    }
    if (depth === 0 && char === '"') quoted = !quoted
    if (!quoted && char === '(') {
      if (depth > 0) comment += char
      depth++
      continue
    }
    if (!quoted && char === ')' && depth > 0) {
      depth--
      if (depth === 0) {
        comments.push(comment.trim())
        comment = ''
        text += ' '
      } else {
        comment += char
      }
      continue
    }
    if (depth > 0) comment += char
    else text += char
  }
  return { text: text.replace(/\s+/g, ' ').trim(), comments }
}

const LOCAL_PART = /^(?:"(?:[^"\\]|\\.)*"|[A-Za-z0-9!#$%&'*+/=?^_`{|}~\u0080-\uffff-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~\u0080-\uffff-]+)*)$/
const DOMAIN = /^(?:\[[^\]\\]*\]|[A-Za-z0-9\u0080-\uffff](?:[A-Za-z0-9\u0080-\uffff-]*[A-Za-z0-9\u0080-\uffff])?(?:\.[A-Za-z0-9\u0080-\uffff](?:[A-Za-z0-9\u0080-\uffff-]*[A-Za-z0-9\u0080-\uffff])?)*\.?)$/

export function parseAddrSpec(value: string): { address: string; localPart: string; domain: string; valid: boolean; problems: string[] } {
  const problems: string[] = []
  let address = value.trim()
  // Obsolete source route: <@relay.example:user@example.com>
  const route = /^@[^:]+:(.+)$/.exec(address)
  if (route) {
    problems.push('Contains an obsolete source route.')
    address = route[1]
  }
  if (address === '') return { address: '', localPart: '', domain: '', valid: false, problems: ['Empty address.'] }
  const at = address.lastIndexOf('@')
  if (at <= 0 || at === address.length - 1) {
    return { address, localPart: at > 0 ? address.slice(0, at) : address, domain: '', valid: false, problems: [...problems, 'Not a valid addr-spec (expected local-part@domain).'] }
  }
  const localPart = address.slice(0, at)
  const domainPart = address.slice(at + 1)
  if (!LOCAL_PART.test(localPart)) problems.push('Local part contains characters that are not allowed without quoting.')
  if (!DOMAIN.test(domainPart)) problems.push('Domain is not syntactically valid.')
  const domain = domainPart.toLowerCase().replace(/\.$/, '')
  return { address: `${localPart}@${domainPart}`, localPart, domain, valid: problems.length === 0, problems }
}

export function parseMailbox(text: string, group?: string): MailAddress {
  const raw = text
  const { text: clean, comments } = extractComments(text)
  const angleStart = clean.lastIndexOf('<')
  const angleEnd = clean.lastIndexOf('>')
  let displayName = ''
  let spec: string
  const problems: string[] = []
  if (angleStart !== -1) {
    if (angleEnd < angleStart) problems.push('Unterminated angle bracket.')
    spec = clean.slice(angleStart + 1, angleEnd > angleStart ? angleEnd : undefined).trim()
    displayName = safeDecodeWords(unquote(clean.slice(0, angleStart).trim()))
  } else {
    spec = clean
    // Obsolete style "user@example.com (Display Name)".
    if (comments.length) displayName = safeDecodeWords(comments.join(' '))
  }
  if (angleStart !== -1 && spec === '') {
    return { raw, displayName, address: '', localPart: '', domain: '', group, valid: true, problems: ['Null address (<>), used for bounce messages.'] }
  }
  const parsed = parseAddrSpec(spec)
  return {
    raw, displayName, address: parsed.address, localPart: parsed.localPart, domain: parsed.domain, group,
    valid: parsed.valid && problems.length === 0, problems: [...problems, ...parsed.problems],
  }
}

/** Parses an RFC 5322 address-list (also accepts a single mailbox). */
export function parseAddressList(value: string | undefined): MailAddress[] {
  if (!value || !value.trim()) return []
  return splitAddressList(value).map(segment => parseMailbox(segment.text, segment.group))
}

export function formatAddress(address: MailAddress): string {
  if (!address.address) return address.raw
  return address.displayName ? `${address.displayName} <${address.address}>` : address.address
}
