import type { EmailMessage } from '../../email/models/email'
import { getHeader, getHeaders } from '../../email/models/email'
import type { AnalysisResult, Confidence, ReceivedHop } from '../types'
import { parseIp } from '../../../utils/ip'

export interface SpfInputs {
  ip?: string
  /** MAIL FROM address; for a null reverse-path this is postmaster@<helo>. */
  mailFrom?: string
  helo?: string
  /** True when the Return-Path was "<>" (bounce/notification). */
  nullSender: boolean
  confidence: Confidence
  /** Human-readable explanation of how each input was chosen and how reliable it is. */
  derivation: string
}

interface ReceivedSpfFields {
  clientIp?: string
  envelopeFrom?: string
  helo?: string
}

/** Extracts key=value pairs from the topmost Received-SPF header (RFC 7208 section 9.1). */
export function parseReceivedSpf(value: string): ReceivedSpfFields {
  const fields: ReceivedSpfFields = {}
  const pattern = /\b(client-ip|envelope-from|helo)\s*=\s*(?:"([^"]*)"|([^;\s]+))/gi
  for (const match of value.matchAll(pattern)) {
    const key = match[1].toLowerCase()
    const text = (match[2] ?? match[3] ?? '').trim()
    if (key === 'client-ip') fields.clientIp ??= text
    else if (key === 'envelope-from') fields.envelopeFrom ??= text.replace(/^<|>$/g, '')
    else fields.helo ??= text
  }
  return fields
}

function hostMatches(host: string | undefined, authservId: string): boolean {
  if (!host) return false
  const a = host.toLowerCase().replace(/\.$/, '')
  const b = authservId.toLowerCase().replace(/\.$/, '')
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`)
}

interface IpChoice {
  hop?: ReceivedHop
  ip?: string
  helo?: string
  confidence: Confidence
  explanation: string
}

function chooseClientIp(
  message: Pick<EmailMessage, 'headers'>,
  result: Pick<AnalysisResult, 'routing' | 'authentication'>,
  receivedSpf: ReceivedSpfFields,
): IpChoice {
  const hops = result.routing.hops
  // hops are chronological (oldest first); walk from the topmost hop down while trusted.
  let entry: ReceivedHop | undefined
  for (let i = hops.length - 1; i >= 0 && hops[i].trust === 'trusted'; i--) entry = hops[i]
  if (entry?.fromIp) {
    return {
      hop: entry,
      ip: entry.fromIp.ip,
      helo: entry.helo ?? entry.fromHost,
      confidence: 'medium',
      explanation: `Client IP ${entry.fromIp.ip} comes from Received hop ${entry.hopNumber}, the point where the message entered your configured trust boundary (added by ${entry.byHost ?? 'an unnamed host'}).`,
    }
  }

  const authservIds = [...new Set(
    [...result.authentication.spf, ...result.authentication.dkim, ...result.authentication.dmarc]
      .filter(entry => entry.sourceType === 'reported' && entry.authservId)
      .map(entry => entry.authservId as string),
  )]
  for (let i = hops.length - 1; i >= 0; i--) {
    const hop = hops[i]
    const authserv = authservIds.find(id => hostMatches(hop.byHost, id))
    if (authserv && hop.fromIp) {
      return {
        hop,
        ip: hop.fromIp.ip,
        helo: hop.helo ?? hop.fromHost,
        confidence: 'low',
        explanation: `Client IP ${hop.fromIp.ip} comes from Received hop ${hop.hopNumber}, whose receiving host (${hop.byHost}) matches the authserv-id "${authserv}" of an Authentication-Results header. No trust boundary is configured, so this is a best-effort guess.`,
      }
    }
  }

  if (receivedSpf.clientIp && parseIp(receivedSpf.clientIp)) {
    return {
      ip: parseIp(receivedSpf.clientIp)?.ip,
      helo: receivedSpf.helo,
      confidence: 'low',
      explanation: `Client IP ${receivedSpf.clientIp} is taken from the topmost Received-SPF header, which is a claim by a receiving system and could have been added by anyone along the path.`,
    }
  }

  const topmostWithIp = [...hops].reverse().find(hop => hop.fromIp)
  if (topmostWithIp?.fromIp) {
    return {
      hop: topmostWithIp,
      ip: topmostWithIp.fromIp.ip,
      helo: topmostWithIp.helo ?? topmostWithIp.fromHost,
      confidence: 'low',
      explanation: `Client IP ${topmostWithIp.fromIp.ip} is the connecting address in the topmost Received header that records one (hop ${topmostWithIp.hopNumber}). Without a configured trust boundary this may be an internal relay rather than the server that connected to the receiving organisation.`,
    }
  }

  const hasReceived = getHeaders(message, 'received').length > 0
  return {
    confidence: 'low',
    explanation: hasReceived
      ? 'No Received header records a usable connecting IP address, so the SPF client IP is unknown.'
      : 'There are no Received headers, so the SPF client IP is unknown.',
  }
}

/**
 * Chooses SPF check_host() inputs from the available evidence. The SMTP session
 * itself is never visible in a stored message, so every choice is a best-effort
 * reconstruction and is explained in `derivation`.
 */
export function deriveSpfInputs(
  message: Pick<EmailMessage, 'headers'>,
  result: Pick<AnalysisResult, 'routing' | 'authentication'>,
): SpfInputs {
  const receivedSpfHeader = getHeader(message, 'received-spf')
  const receivedSpf = receivedSpfHeader ? parseReceivedSpf(receivedSpfHeader.value) : {}
  const choice = chooseClientIp(message, result, receivedSpf)
  const notes = [choice.explanation]

  const reportedMailFrom = result.authentication.spf
    .filter(entry => entry.sourceType === 'reported')
    .map(entry => entry.properties['smtp.mailfrom'])
    .find(Boolean)
  const reportedHelo = result.authentication.spf
    .filter(entry => entry.sourceType === 'reported')
    .map(entry => entry.properties['smtp.helo'])
    .find(Boolean)

  const helo = choice.helo ?? receivedSpf.helo ?? reportedHelo
  if (helo) notes.push(`HELO identity "${helo}" ${choice.helo ? 'is taken from the same Received hop' : 'is taken from a Received-SPF or Authentication-Results claim'}.`)

  let mailFrom: string | undefined
  let nullSender = false
  const returnPath = getHeader(message, 'return-path')
  const returnPathValue = returnPath?.value.trim()
  if (returnPathValue !== undefined && /^<\s*>$/.test(returnPathValue)) {
    nullSender = true
    if (helo) {
      mailFrom = `postmaster@${helo}`
      notes.push(`The Return-Path is empty ("<>"), so per RFC 7208 section 2.4 the HELO identity is used: postmaster@${helo}.`)
    } else {
      notes.push('The Return-Path is empty ("<>") and no HELO identity is known, so SPF cannot be evaluated.')
    }
  } else if (returnPathValue) {
    const address = /<([^<>]*)>/.exec(returnPathValue)?.[1] ?? returnPathValue
    mailFrom = address.trim()
    notes.push(`MAIL FROM "${mailFrom}" is taken from the Return-Path header, which the final delivery server normally writes from the SMTP envelope.`)
  } else if (receivedSpf.envelopeFrom) {
    mailFrom = receivedSpf.envelopeFrom
    notes.push(`MAIL FROM "${mailFrom}" is taken from the Received-SPF envelope-from field (no Return-Path header).`)
  } else if (reportedMailFrom) {
    mailFrom = reportedMailFrom
    notes.push(`MAIL FROM "${mailFrom}" is taken from the smtp.mailfrom property of an Authentication-Results header (no Return-Path header).`)
  } else {
    notes.push('No Return-Path or other envelope-sender evidence is present, so the MAIL FROM identity is unknown.')
  }

  const ipInfo = choice.ip ? parseIp(choice.ip) : undefined
  if (ipInfo && ipInfo.classification !== 'public' && ipInfo.classification !== 'documentation') {
    notes.push(`The chosen IP is a ${ipInfo.classification} address, which suggests an internal relay; the real external client may differ.`)
  }
  notes.push('A stored message does not contain the SMTP session, so these inputs are a reconstruction rather than what the receiving server actually saw.')

  return { ip: choice.ip, mailFrom, helo, nullSender, confidence: choice.confidence, derivation: notes.join(' ') }
}
