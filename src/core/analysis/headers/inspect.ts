import type { EmailMessage, HeaderField } from '../../email/models/email'
import { PRIORITY_HEADERS } from '../../email/models/email'
import { SINGLETON_FIELDS, stripComments } from '../../email/normalisation/headers'
import { formatAddress, parseAddressList } from '../../email/normalisation/addresses'
import { parseDate } from '../../email/normalisation/message'
import { parseDkimSignature, parseTagList } from '../dkim/signature'
import { parseAuthenticationResults, parseReceivedSpf } from '../authentication/reported'
import { parseReceived, summariseReceived } from '../received/parse'
import type { AnalysisOptions, HeaderInspection, HeaderOccurrence } from '../types'
import { describeHeader } from './catalogue'

/** A Date header more than this far ahead of the analysis time is reported as a future date. */
export const FUTURE_DATE_TOLERANCE_SECONDS = 60 * 60

const ADDRESS_FIELDS = new Set(['from', 'sender', 'reply-to', 'to', 'cc', 'bcc', 'return-path', 'resent-from', 'resent-sender', 'delivered-to'])
const EXPECTED_FIELDS: Record<string, string> = {
  from: 'From is required by RFC 5322; without it the author cannot be identified.',
  date: 'Date is required by RFC 5322.',
  'message-id': 'Message-ID is strongly recommended by RFC 5322 and almost always added by legitimate mail systems.',
}
const TRANSFER_ENCODINGS = new Set(['7bit', '8bit', 'binary', 'quoted-printable', 'base64'])

type Detail = { label: string; value: string }

function parseOccurrence(header: HeaderField, nowMs: number): { parsed: string; anomalies: string[]; details: Detail[] } {
  const anomalies: string[] = []
  const details: Detail[] = []
  const add = (label: string, value: string | number | undefined) => {
    if (value !== undefined && value !== '') details.push({ label, value: String(value) })
  }
  let parsed = header.decoded

  if (ADDRESS_FIELDS.has(header.key)) {
    const list = parseAddressList(header.decoded)
    parsed = list.map(formatAddress).join('; ') || '(no address)'
    list.forEach((address, i) => {
      add(`Address ${i + 1}`, address.address || '(empty)')
      if (address.displayName) add(`Display name ${i + 1}`, address.displayName)
      for (const problem of address.problems) anomalies.push(`${address.raw.trim() || 'Address'}: ${problem}`)
    })
    if ((header.key === 'sender' || header.key === 'return-path') && list.length > 1) anomalies.push(`${header.name} should contain a single address.`)
    if (header.key === 'from' && list.length > 1) anomalies.push('More than one author address; RFC 5322 then requires a Sender field and DMARC cannot evaluate a single author domain.')
  } else {
    switch (header.key) {
      case 'date': {
        const date = parseDate(header.value)
        if (date?.valid && date.iso) {
          parsed = date.iso
          if (Number.isFinite(nowMs) && Date.parse(date.iso) - nowMs > FUTURE_DATE_TOLERANCE_SECONDS * 1000) anomalies.push('The date is in the future relative to the analysis time.')
        } else {
          parsed = 'Unparseable date'
          anomalies.push('The date could not be parsed as an RFC 5322 date-time.')
        }
        break
      }
      case 'message-id': {
        const value = stripComments(header.value)
        parsed = value
        if (!/^<[^<>\s@]+@[^<>\s@]+>$/.test(value)) anomalies.push('Not in the expected <unique-part@domain> form.')
        const domain = /@([^>]+)>/.exec(value)?.[1]
        add('Domain part', domain)
        break
      }
      case 'received': {
        const received = parseReceived(header.value)
        parsed = summariseReceived(received)
        add('From (as written)', received.fromHost)
        add('HELO/EHLO', received.helo)
        add('Reverse DNS', received.reverseDns)
        add('Source IP', received.fromIp ? `${received.fromIp.ip} (${received.fromIp.classification})` : undefined)
        add('Received by', received.byHost)
        add('Receiver IP', received.byIp ? `${received.byIp.ip} (${received.byIp.classification})` : undefined)
        add('Protocol', received.protocol)
        add('TLS', received.tls)
        add('Via', received.via)
        add('ID', received.id)
        add('For', received.for)
        add('Envelope sender', received.envelopeFrom)
        add('Software', received.software.join(', '))
        add('Timestamp', received.timestamp ? (received.timestamp.iso ?? `${received.timestamp.raw} (unparseable)`) : undefined)
        if (!received.timestamp) anomalies.push('No timestamp after ";".')
        else if (!received.timestamp.valid) anomalies.push('Timestamp could not be parsed.')
        if (!received.byHost && !received.fromHost) anomalies.push('No recognised "from" or "by" clause.')
        anomalies.push(...received.notes)
        break
      }
      case 'authentication-results': {
        const ar = parseAuthenticationResults(header.value)
        parsed = `${ar.authservId ?? '(no authserv-id)'}: ${ar.none ? 'none' : ar.results.map(r => `${r.method}=${r.result}`).join(', ') || '(no results)'}`
        add('authserv-id', ar.authservId)
        add('Version', ar.version)
        for (const r of ar.results) {
          const props = Object.entries(r.properties).map(([k, v]) => `${k}=${v}`).join(' ')
          add(r.method, `${r.result}${r.reason ? ` (reason: ${r.reason})` : ''}${props ? ` ${props}` : ''}${r.comments.length ? ` — ${r.comments.join('; ')}` : ''}`)
        }
        anomalies.push(...ar.problems)
        break
      }
      case 'received-spf': {
        const spf = parseReceivedSpf(header.value)
        parsed = `${spf.result ?? 'unknown'}${spf.properties['envelope-from'] ? ` for ${spf.properties['envelope-from']}` : ''}${spf.properties['client-ip'] ? ` from ${spf.properties['client-ip']}` : ''}`
        add('Result', spf.result)
        add('Comment', spf.comment)
        for (const [k, v] of Object.entries(spf.properties)) add(k, v)
        anomalies.push(...spf.problems)
        break
      }
      case 'dkim-signature': {
        const sig = parseDkimSignature(header, Math.floor(nowMs / 1000))
        parsed = `d=${sig.domain ?? '?'} s=${sig.selector ?? '?'} a=${sig.algorithm ?? '?'} c=${sig.headerCanonicalisation}/${sig.bodyCanonicalisation}`
        add('Signing domain (d=)', sig.domain)
        add('Selector (s=)', sig.selector)
        add('Algorithm (a=)', sig.algorithm)
        add('Canonicalisation (c=)', `${sig.headerCanonicalisation}/${sig.bodyCanonicalisation}`)
        add('Signed header fields (h=)', sig.signedHeaders.join(', '))
        add('Agent or user identifier (i=)', sig.identity)
        add('Signature timestamp (t=)', sig.timestamp !== undefined ? new Date(sig.timestamp * 1000).toISOString() : undefined)
        add('Expiration (x=)', sig.expiration !== undefined ? new Date(sig.expiration * 1000).toISOString() : undefined)
        add('Body length limit (l=)', sig.bodyLength)
        anomalies.push(...sig.problems)
        break
      }
      case 'arc-authentication-results': {
        const instance = /^\s*i\s*=\s*(\d+)\s*;/.exec(header.value)
        const ar = parseAuthenticationResults(header.value.replace(/^\s*i\s*=\s*\d+\s*;/, ''))
        parsed = `i=${instance?.[1] ?? '?'} ${ar.authservId ?? ''}: ${ar.results.map(r => `${r.method}=${r.result}`).join(', ')}`
        add('Instance (i=)', instance?.[1])
        add('authserv-id', ar.authservId)
        if (!instance) anomalies.push('Missing instance tag i=.')
        break
      }
      case 'arc-seal':
      case 'arc-message-signature': {
        const { tags, problems } = parseTagList(header.value)
        parsed = Object.entries(tags).filter(([k]) => k !== 'b' && k !== 'bh').map(([k, v]) => `${k}=${v.replace(/\s+/g, '')}`).join(' ')
        for (const [k, v] of Object.entries(tags)) if (k !== 'b') add(`${k}=`, v.replace(/\s+/g, ''))
        anomalies.push(...problems)
        break
      }
      case 'content-type': {
        const [type, ...params] = header.value.split(';')
        parsed = type.trim().toLowerCase()
        add('Media type', parsed)
        for (const param of params) {
          const eq = param.indexOf('=')
          if (eq > 0) add(param.slice(0, eq).trim().toLowerCase(), param.slice(eq + 1).trim().replace(/^"|"$/g, ''))
        }
        if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(type.trim())) anomalies.push('Media type is not in type/subtype form.')
        if (/^multipart\//i.test(type.trim()) && !/boundary\s*=/i.test(header.value)) anomalies.push('Multipart type without a boundary parameter.')
        break
      }
      case 'mime-version': {
        parsed = stripComments(header.value)
        if (parsed !== '1.0') anomalies.push('MIME-Version should be 1.0.')
        break
      }
      case 'content-transfer-encoding': {
        parsed = stripComments(header.value).toLowerCase()
        if (!TRANSFER_ENCODINGS.has(parsed) && !parsed.startsWith('x-')) anomalies.push(`"${parsed}" is not a standard transfer encoding.`)
        break
      }
    }
  }

  add('Field name as written', header.name)
  add('Position in header block', header.index + 1)
  add('Line number', header.line)
  add('Folded lines', header.raw.split(/\r\n|\n|\r/).length)
  if (header.decoded !== header.value) add('Encoded form', header.value)
  return { parsed, anomalies, details }
}

export function inspectHeaders(message: Pick<EmailMessage, 'headers'>, options: Pick<AnalysisOptions, 'now'> = {}): HeaderInspection[] {
  const nowMs = Date.parse(options.now ?? new Date().toISOString())
  const keys: string[] = [...PRIORITY_HEADERS]
  for (const header of message.headers) if (!keys.includes(header.key)) keys.push(header.key)

  return keys.map(key => {
    const fields = message.headers.filter(header => header.key === key)
    const description = describeHeader(key, fields[0]?.name ?? key)
    const occurrences: HeaderOccurrence[] = fields.map(field => {
      const { parsed, anomalies, details } = parseOccurrence(field, nowMs)
      return {
        index: field.index,
        raw: field.raw,
        value: field.value,
        decoded: field.decoded,
        parsed,
        anomalies: [...field.anomalies, ...anomalies],
        technicalDetails: details,
      }
    })
    const anomalies: string[] = []
    if (SINGLETON_FIELDS.has(key) && fields.length > 1) anomalies.push(`${description.name} appears ${fields.length} times but RFC 5322 allows it only once.`)
    if (!fields.length && EXPECTED_FIELDS[key]) anomalies.push(`Absent. ${EXPECTED_FIELDS[key]}`)
    return {
      key,
      name: description.name,
      present: fields.length > 0,
      occurrences,
      purpose: description.purpose,
      investigationRelevance: description.investigationRelevance,
      anomalies,
    }
  })
}

export function duplicateSingletons(message: Pick<EmailMessage, 'headers'>): { key: string; name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>()
  for (const header of message.headers) {
    if (!SINGLETON_FIELDS.has(header.key)) continue
    const entry = counts.get(header.key) ?? { name: header.name, count: 0 }
    entry.count++
    counts.set(header.key, entry)
  }
  return [...counts.entries()].filter(([, v]) => v.count > 1).map(([key, v]) => ({ key, ...v }))
}
