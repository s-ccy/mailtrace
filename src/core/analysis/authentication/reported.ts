import type { EmailMessage, HeaderField } from '../../email/models/email'
import { parseTagList } from '../dkim/signature'
import { domainOfIdentity } from '../dmarc/alignment'
import type { AuthProtocol, AuthResultEntry, Confidence, HopTrust, TrustBoundary } from '../types'
import { explainResult, recommendedStepsFor } from './explanations'

/** Fixed limitation attached to every reported result. */
export const REPORTED_LIMITATION =
  'A reported result is a claim added by a mail server; MailTrace has not re-verified it. Anyone who handled the message before it reached that server could also have inserted a header that looks like this.'

// ---------------------------------------------------------------------------
// Authentication-Results (RFC 8601)
// ---------------------------------------------------------------------------

export interface ResInfo {
  method: string
  methodVersion?: string
  result: string
  reason?: string
  /** ptype.property=value pairs and any other key=value tokens, keys lower-cased. */
  properties: Record<string, string>
  comments: string[]
  /** The resinfo text as written (comments included). */
  raw: string
}

export interface ParsedAuthenticationResults {
  authservId?: string
  version?: string
  /** True when the header states `none` (no authentication was performed). */
  none: boolean
  results: ResInfo[]
  comments: string[]
  problems: string[]
}

interface Segment {
  text: string
  comments: string[]
  raw: string
}

/** Splits on top-level semicolons, separating comments (nesting supported) and honouring quoted strings. */
function splitSegments(value: string): Segment[] {
  const segments: Segment[] = []
  let text = ''
  let raw = ''
  let comment = ''
  let comments: string[] = []
  let depth = 0
  let quoted = false
  const flush = () => {
    segments.push({ text: text.trim(), comments, raw: raw.trim() })
    text = ''
    raw = ''
    comments = []
  }
  for (let i = 0; i < value.length; i++) {
    const char = value[i]
    if (char === '\\' && (quoted || depth > 0)) {
      const next = value[i + 1] ?? ''
      raw += char + next
      if (depth > 0) comment += next
      else text += char + next
      i++
      continue
    }
    if (depth === 0 && char === '"') {
      quoted = !quoted
      text += char
      raw += char
      continue
    }
    if (!quoted && char === '(') {
      if (depth > 0) comment += char
      depth++
      raw += char
      text += ' '
      continue
    }
    if (!quoted && char === ')' && depth > 0) {
      depth--
      raw += char
      if (depth === 0) {
        comments.push(comment.trim().replace(/\s+/g, ' '))
        comment = ''
      } else comment += char
      continue
    }
    if (depth > 0) {
      comment += char
      raw += char
      continue
    }
    if (!quoted && char === ';') {
      flush()
      continue
    }
    text += char
    raw += char
  }
  if (comment.trim()) comments.push(comment.trim())
  flush()
  return segments.filter(segment => segment.text || segment.comments.length)
}

function splitWords(text: string): string[] {
  const normalised = text.replace(/\s*=\s*/g, '=')
  const words: string[] = []
  let current = ''
  let quoted = false
  for (const char of normalised) {
    if (char === '"') {
      quoted = !quoted
      current += char
    } else if (!quoted && /\s/.test(char)) {
      if (current) words.push(current)
      current = ''
    } else current += char
  }
  if (current) words.push(current)
  return words
}

const unquote = (value: string) => (/^".*"$/s.test(value) ? value.slice(1, -1).replace(/\\(.)/g, '$1') : value)

export function parseAuthenticationResults(value: string): ParsedAuthenticationResults {
  const segments = splitSegments(value)
  const result: ParsedAuthenticationResults = { none: false, results: [], comments: [], problems: [] }
  if (!segments.length) {
    result.problems.push('Empty Authentication-Results value.')
    return result
  }
  const [head, ...rest] = segments
  const headWords = splitWords(head.text)
  result.comments.push(...head.comments)
  if (!headWords.length || headWords[0].includes('=')) {
    result.problems.push('The authserv-id (the name of the reporting system) is missing; the first element should identify the server that produced the results.')
    if (headWords.length) rest.unshift(head)
  } else {
    result.authservId = unquote(headWords[0]).toLowerCase()
    if (headWords[1] && /^\d+$/.test(headWords[1])) result.version = headWords[1]
    if (result.version && result.version !== '1') result.problems.push(`Unknown Authentication-Results version ${result.version}.`)
  }

  for (const segment of rest) {
    const words = splitWords(segment.text)
    if (words.length === 1 && words[0].toLowerCase() === 'none') {
      result.none = true
      result.comments.push(...segment.comments)
      continue
    }
    if (!words.length) {
      result.comments.push(...segment.comments)
      continue
    }
    const first = /^([A-Za-z0-9_-]+)(?:\/(\d+))?=(.+)$/.exec(words[0])
    if (!first) {
      result.problems.push(`Could not interpret "${segment.raw.slice(0, 80)}" as method=result.`)
      continue
    }
    const info: ResInfo = {
      method: first[1].toLowerCase(),
      methodVersion: first[2],
      result: unquote(first[3]).toLowerCase(),
      properties: {},
      comments: segment.comments,
      raw: segment.raw,
    }
    for (const word of words.slice(1)) {
      const eq = word.indexOf('=')
      if (eq <= 0) {
        result.problems.push(`Unexpected token "${word.slice(0, 40)}" in ${info.method} result.`)
        continue
      }
      const key = word.slice(0, eq).toLowerCase()
      const propertyValue = unquote(word.slice(eq + 1))
      if (key === 'reason') info.reason = propertyValue
      else info.properties[key] = propertyValue
    }
    result.results.push(info)
  }
  return result
}

// ---------------------------------------------------------------------------
// Received-SPF (RFC 7208 section 9.1)
// ---------------------------------------------------------------------------

export interface ParsedReceivedSpf {
  result?: string
  comment?: string
  /** Key-value pairs such as client-ip, envelope-from, helo, receiver, identity. */
  properties: Record<string, string>
  /** The host named at the start of the comment ("example.net: domain of ..."), when present. */
  commentReporter?: string
  problems: string[]
}

export function parseReceivedSpf(value: string): ParsedReceivedSpf {
  const problems: string[] = []
  const match = /^\s*([A-Za-z]+)\b\s*(.*)$/s.exec(value)
  if (!match) return { properties: {}, problems: ['Received-SPF value has no result.'] }
  const result = match[1].toLowerCase()
  if (!['pass', 'fail', 'softfail', 'neutral', 'none', 'temperror', 'permerror'].includes(result)) {
    problems.push(`"${match[1]}" is not an SPF result defined by RFC 7208.`)
  }
  let rest = match[2]
  let comment: string | undefined
  if (rest.startsWith('(')) {
    let depth = 0
    let end = -1
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '(') depth++
      else if (rest[i] === ')') {
        depth--
        if (depth === 0) {
          end = i
          break
        }
      }
    }
    comment = (end === -1 ? rest.slice(1) : rest.slice(1, end)).trim()
    rest = end === -1 ? '' : rest.slice(end + 1)
  }
  const properties: Record<string, string> = {}
  // Key names such as client-ip and envelope-from contain hyphens, so parse them directly.
  for (const part of rest.split(';')) {
    const kv = /^\s*([A-Za-z][A-Za-z0-9-]*)\s*=\s*(.*?)\s*$/s.exec(part)
    if (kv) properties[kv[1].toLowerCase()] = unquote(kv[2])
  }
  const commentReporter = comment ? /^([A-Za-z0-9.-]+\.[A-Za-z]{2,}):/.exec(comment)?.[1]?.toLowerCase() : undefined
  return { result, comment, properties, commentReporter, problems }
}

// ---------------------------------------------------------------------------
// Collection with provenance
// ---------------------------------------------------------------------------

export function reporterTrustFor(authservId: string | undefined, boundary: TrustBoundary): { trust: HopTrust; explanation: string } {
  const trusted = boundary.trustedAuthservIds.map(id => id.trim().toLowerCase()).filter(Boolean)
  if (!authservId) return { trust: 'unknown', explanation: 'The header does not name the reporting system, so its trustworthiness cannot be assessed.' }
  if (trusted.includes(authservId.toLowerCase())) {
    return { trust: 'trusted', explanation: `"${authservId}" is in your list of trusted authserv-ids. The result is still a report, not an independent verification.` }
  }
  if (!trusted.length) {
    return { trust: 'unknown', explanation: `No trusted authserv-ids are configured, so it is unknown whether "${authservId}" is your own receiving system or a value supplied by someone else.` }
  }
  return { trust: 'untrusted', explanation: `"${authservId}" is not in your list of trusted authserv-ids; the result may have been added by a system outside your control, including the sender.` }
}

const confidenceForTrust = (trust: HopTrust): Confidence => (trust === 'trusted' ? 'high' : trust === 'unknown' ? 'medium' : 'low')

export interface ReportedAuthentication {
  spf: AuthResultEntry[]
  dkim: AuthResultEntry[]
  dmarc: AuthResultEntry[]
  arc: AuthResultEntry[]
  /** Results for methods other than SPF/DKIM/DMARC/ARC, e.g. `iprev=pass` (informational). */
  otherMethods: { authservId?: string; method: string; result: string; headerIndex: number }[]
  /** Header index of the Authentication-Results header MailTrace relies on, if any. */
  primaryHeaderIndex?: number
  primaryAuthservId?: string
  primaryEntryIds: string[]
  primaryExplanation: string
  notes: string[]
  problems: string[]
}

function entryFromResInfo(
  info: ResInfo, protocol: AuthProtocol, header: HeaderField, authservId: string | undefined, boundary: TrustBoundary, ordinal: number,
): AuthResultEntry {
  const { trust, explanation: trustText } = reporterTrustFor(authservId, boundary)
  const p = info.properties
  let evaluatedIdentity: string | undefined
  let evaluatedDomain: string | undefined
  if (protocol === 'spf') {
    const mailFrom = p['smtp.mailfrom']
    evaluatedIdentity = mailFrom || p['smtp.helo']
    evaluatedDomain = domainOfIdentity(mailFrom && mailFrom !== '<>' ? mailFrom : p['smtp.helo'])
  } else if (protocol === 'dkim') {
    evaluatedIdentity = p['header.i'] ?? p['header.d']
    evaluatedDomain = p['header.d'] && p['header.d'] !== 'none' ? p['header.d'].toLowerCase() : domainOfIdentity(p['header.i'])
  } else if (protocol === 'dmarc') {
    evaluatedIdentity = p['header.from']
    evaluatedDomain = domainOfIdentity(p['header.from'])
  }
  const evidence = [`${header.name} header #${header.index + 1}${authservId ? ` from ${authservId}` : ''}: ${info.raw}`]
  for (const comment of info.comments) evidence.push(`Comment: ${comment}`)
  return {
    id: `reported-h${header.index}-${protocol}-${ordinal}`,
    protocol,
    sourceType: 'reported',
    sourceHeader: header.raw,
    sourceHeaderName: header.name,
    authservId,
    reporterTrust: trust,
    evaluatedDomain,
    evaluatedIdentity,
    result: info.result,
    confidence: confidenceForTrust(trust),
    limitations: [REPORTED_LIMITATION, trustText],
    evidence,
    online: false,
    properties: { ...p, ...(info.methodVersion ? { 'method.version': info.methodVersion } : {}) },
    reason: info.reason,
    explanation: explainResult(protocol, info.result),
    recommendedSteps: recommendedStepsFor(protocol, info.result, 'reported'),
  }
}

function receivedSpfEntry(header: HeaderField, boundary: TrustBoundary): AuthResultEntry {
  const parsed = parseReceivedSpf(header.value)
  const p = parsed.properties
  const authservId = p.receiver?.toLowerCase() ?? parsed.commentReporter
  const { trust, explanation: trustText } = reporterTrustFor(authservId, boundary)
  const envelopeFrom = p['envelope-from']
  const useHelo = p.identity?.toLowerCase() === 'helo' || !envelopeFrom || envelopeFrom === '<>'
  const result = parsed.result ?? 'unknown'
  const evidence = [`${header.name} header #${header.index + 1}: ${header.value}`]
  if (parsed.problems.length) evidence.push(...parsed.problems)
  return {
    id: `reported-h${header.index}-spf-0`,
    protocol: 'spf',
    sourceType: 'reported',
    sourceHeader: header.raw,
    sourceHeaderName: header.name,
    authservId,
    reporterTrust: trust,
    evaluatedIdentity: useHelo ? p.helo : envelopeFrom,
    evaluatedDomain: domainOfIdentity(useHelo ? p.helo : envelopeFrom),
    result,
    confidence: confidenceForTrust(trust),
    limitations: [REPORTED_LIMITATION, trustText],
    evidence,
    online: false,
    properties: p,
    reason: parsed.comment,
    explanation: explainResult('spf', result),
    recommendedSteps: recommendedStepsFor('spf', result, 'reported'),
  }
}

function arcEntries(message: Pick<EmailMessage, 'headers'>, boundary: TrustBoundary): AuthResultEntry[] {
  const entries: AuthResultEntry[] = []
  for (const header of message.headers) {
    if (!['arc-authentication-results', 'arc-seal', 'arc-message-signature'].includes(header.key)) continue
    const instance = /(?:^|;)\s*i\s*=\s*(\d+)/.exec(header.value)?.[1]
    let result: string
    let authservId: string | undefined
    let properties: Record<string, string> = { instance: instance ?? 'unknown' }
    let explanation: string
    if (header.key === 'arc-authentication-results') {
      const withoutInstance = header.value.replace(/^\s*i\s*=\s*\d+\s*;/, '')
      const parsed = parseAuthenticationResults(withoutInstance)
      authservId = parsed.authservId
      result = parsed.results.map(r => `${r.method}=${r.result}`).join(' ') || (parsed.none ? 'none' : 'unparsed')
      for (const r of parsed.results) properties[r.method] = r.result
      explanation = `ARC instance ${instance ?? '?'}: authentication results recorded by an intermediary${authservId ? ` (${authservId})` : ''} before it passed the message on. Useful context for forwarded or mailing-list mail; MailTrace does not validate the ARC chain.`
    } else {
      const { tags } = parseTagList(header.value)
      properties = { ...properties, ...tags }
      delete properties.b
      authservId = tags.d?.toLowerCase()
      if (header.key === 'arc-seal') {
        result = `cv=${tags.cv ?? 'missing'}`
        explanation = `ARC-Seal for instance ${instance ?? '?'} signed by ${tags.d ?? 'an unnamed domain'}; cv= records the chain validation status that sealer claimed. The seal has not been cryptographically checked.`
      } else {
        result = 'signature-present'
        explanation = `ARC-Message-Signature for instance ${instance ?? '?'} by ${tags.d ?? 'an unnamed domain'}. It has not been cryptographically checked.`
      }
    }
    const { trust, explanation: trustText } = reporterTrustFor(authservId, boundary)
    entries.push({
      id: `reported-h${header.index}-arc-0`,
      protocol: 'arc',
      sourceType: 'reported',
      sourceHeader: header.raw,
      sourceHeaderName: header.name,
      authservId,
      reporterTrust: trust,
      evaluatedDomain: authservId,
      result,
      confidence: 'low',
      limitations: [REPORTED_LIMITATION, trustText, 'ARC (RFC 8617) is experimental; receivers decide individually whether to rely on it.'],
      evidence: [`${header.name} header #${header.index + 1}: ${header.value.slice(0, 300)}`],
      online: false,
      properties,
      explanation,
      recommendedSteps: ['Use ARC information to understand forwarding or mailing-list handling; do not treat it as proof of the original sender.'],
    })
  }
  return entries
}

const PROTOCOLS: AuthProtocol[] = ['spf', 'dkim', 'dmarc', 'arc']

/**
 * Collects every reported authentication result with provenance.
 * Selection of the result MailTrace relies on ("primary"): the topmost
 * Authentication-Results header whose authserv-id is trusted; if none is trusted,
 * the topmost Authentication-Results header. When that header has no SPF result, the
 * topmost Received-SPF header is used for SPF. Arrays are ordered primary first.
 */
export function collectReportedResults(message: Pick<EmailMessage, 'headers'>, boundary: TrustBoundary): ReportedAuthentication {
  const out: ReportedAuthentication = { spf: [], dkim: [], dmarc: [], arc: [], otherMethods: [], primaryEntryIds: [], primaryExplanation: '', notes: [], problems: [] }
  const arHeaders = message.headers.filter(header => header.key === 'authentication-results')
  const parsedHeaders = arHeaders.map(header => ({ header, parsed: parseAuthenticationResults(header.value) }))
  const trustedIds = boundary.trustedAuthservIds.map(id => id.toLowerCase())
  const primary = parsedHeaders.find(item => item.parsed.authservId && trustedIds.includes(item.parsed.authservId)) ?? parsedHeaders[0]

  const perHeader = new Map<number, AuthResultEntry[]>()
  for (const { header, parsed } of parsedHeaders) {
    for (const problem of parsed.problems) out.problems.push(`${header.name} header #${header.index + 1}: ${problem}`)
    const entries: AuthResultEntry[] = []
    const counters: Record<string, number> = {}
    for (const info of parsed.results) {
      if ((PROTOCOLS as string[]).includes(info.method)) {
        const protocol = info.method as AuthProtocol
        counters[protocol] = (counters[protocol] ?? 0) + 1
        entries.push(entryFromResInfo(info, protocol, header, parsed.authservId, boundary, counters[protocol] - 1))
      } else {
        out.otherMethods.push({ authservId: parsed.authservId, method: info.method, result: info.result, headerIndex: header.index })
      }
    }
    perHeader.set(header.index, entries)
  }

  const order = primary ? [primary, ...parsedHeaders.filter(item => item !== primary)] : parsedHeaders
  for (const { header } of order) {
    for (const entry of perHeader.get(header.index) ?? []) out[entry.protocol].push(entry)
  }
  if (primary) {
    out.primaryHeaderIndex = primary.header.index
    out.primaryAuthservId = primary.parsed.authservId
    out.primaryEntryIds = (perHeader.get(primary.header.index) ?? []).map(entry => entry.id)
    const trusted = primary.parsed.authservId !== undefined && trustedIds.includes(primary.parsed.authservId)
    out.primaryExplanation = trusted
      ? `MailTrace relies on Authentication-Results header #${primary.header.index + 1} from the trusted reporter "${primary.parsed.authservId}".`
      : `No Authentication-Results header comes from a trusted reporter, so MailTrace relies on the topmost one (header #${primary.header.index + 1}${primary.parsed.authservId ? ` from "${primary.parsed.authservId}"` : ''}). It was most likely added by the final receiving system, but this has not been confirmed.`
    if (primary.parsed.none) out.notes.push(`The relied-upon Authentication-Results header states "none": the reporting system performed no authentication checks.`)
  }

  const spfHeaders = message.headers.filter(header => header.key === 'received-spf')
  const receivedSpf = spfHeaders.map(header => receivedSpfEntry(header, boundary))
  const primaryHasSpf = out.spf.some(entry => out.primaryEntryIds.includes(entry.id))
  if (receivedSpf.length && !primaryHasSpf) {
    out.primaryEntryIds.push(receivedSpf[0].id)
    out.primaryExplanation += `${out.primaryExplanation ? ' ' : ''}SPF is taken from the topmost Received-SPF header (header #${spfHeaders[0].index + 1}).`
    out.spf.unshift(...receivedSpf)
  } else {
    out.spf.push(...receivedSpf)
  }
  out.arc.push(...arcEntries(message, boundary))

  // Inconsistencies between reporters for the same method.
  for (const protocol of ['spf', 'dkim', 'dmarc'] as const) {
    const byReporter = new Map<string, Set<string>>()
    for (const entry of out[protocol]) {
      const key = `${entry.sourceHeaderName ?? ''} from ${entry.authservId ?? 'an unnamed reporter'}`
      if (!byReporter.has(key)) byReporter.set(key, new Set())
      byReporter.get(key)!.add(entry.result)
    }
    const distinct = new Set([...byReporter.values()].flatMap(set => [...set]))
    if (byReporter.size > 1 && distinct.size > 1) {
      const detail = [...byReporter.entries()].map(([key, results]) => `${key}: ${[...results].join('/')}`).join('; ')
      out.notes.push(`Reporters disagree about ${protocol.toUpperCase()} (${detail}). Forwarding, mailing lists or inserted headers can cause this; MailTrace relies on the primary reporter.`)
    }
  }
  return out
}
