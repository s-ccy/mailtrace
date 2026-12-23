import type { EmailMessage } from '../../email/models/email'
import { getHeaders } from '../../email/models/email'
import { IP_CLASS_DESCRIPTIONS, parseIp } from '../../../utils/ip'
import { formatDuration } from '../../../utils/format'
import { organizationalDomainFromPsl } from '../dmarc/alignment'
import { parseReceived } from '../received/parse'
import type { ParsedReceived } from '../received/parse'
import type {
  AnalysisOptions, Confidence, HopTrust, IpInfo, OriginatingHop, ReceivedHop, RelatedRoutingHeader, RoutingAnalysis,
  RoutingWarning, TrustBoundary,
} from '../types'

/** A later hop more than this many seconds earlier than the previous one is reported as out of order. */
export const CLOCK_SKEW_TOLERANCE_SECONDS = 60
/** Delays between consecutive hops above this value are reported as unusually large. */
export const LARGE_DELAY_SECONDS = 60 * 60
/** Hop timestamps further in the future than this (relative to `options.now`) are reported. */
export const FUTURE_TOLERANCE_SECONDS = 15 * 60
/** More hops than this suggests a mail loop or an unusual relay chain. */
export const MAX_EXPECTED_HOPS = 25

/**
 * Classifications reported as `routing.private-ip`. Documentation ranges
 * (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24, 2001:db8::/32) are deliberately
 * excluded because every synthetic sample uses them; they are noted per hop instead.
 */
const PRIVATE_LIKE = new Set(['private', 'loopback', 'link-local', 'shared', 'unique-local', 'reserved', 'unspecified', 'multicast'])

export const ROUTING_LIMITATIONS = [
  'Received headers are prepended by each receiving server, so the newest hop is normally at the top; the route is shown oldest first.',
  'Received headers below the trust boundary can be forged by the sender or any intermediate system and must not be taken at face value.',
  'The reconstructed route is built only from header text. It does not represent the complete physical path the message took and may omit internal relays, filters and load balancers.',
  'A pasted header does not by itself establish which hops are trustworthy; configure the trust boundary to reflect your own receiving infrastructure.',
]

const RELATED_HEADERS: Record<string, string> = {
  'x-originating-ip': 'Added by some webmail and submission services to record the client IP that submitted the message. It is informational, may be removed or forged, and is not the SPF client IP.',
  'x-forwarded-for': 'Records addresses of clients or proxies that forwarded the message. It can be added by any system and is informational only.',
  'x-forwarded-to': 'Indicates the message was forwarded to another mailbox, which can explain authentication or routing differences.',
  'x-sender-ip': 'Vendor-specific record of the submitting client IP; informational and unverified.',
  'x-client-ip': 'Vendor-specific record of the submitting client IP; informational and unverified.',
  'x-original-to': 'Records the original envelope recipient before aliasing or forwarding.',
}

function hopTrustFor(parsed: ParsedReceived[], boundary: TrustBoundary): HopTrust[] {
  const suffixes = boundary.trustedHostSuffixes.map(s => s.trim().toLowerCase().replace(/^\.|\.$/g, '')).filter(Boolean)
  const configured = boundary.trustedTopHops > 0 || suffixes.length > 0
  if (!configured) return parsed.map(() => 'unknown')
  const bySuffix = (host: string | undefined) => {
    const h = host?.toLowerCase().replace(/\.$/, '')
    return !!h && suffixes.some(s => h === s || h.endsWith(`.${s}`))
  }
  const trust: HopTrust[] = []
  let inTrustedBlock = true
  parsed.forEach((hop, index) => {
    const trusted = index < boundary.trustedTopHops || bySuffix(hop.byHost)
    if (inTrustedBlock && trusted) trust.push('trusted')
    else {
      inTrustedBlock = false
      trust.push('untrusted')
    }
  })
  return trust
}

function confidenceFor(parsed: ParsedReceived): Confidence {
  const hasTime = parsed.timestamp?.valid === true
  if (parsed.byHost && (parsed.fromHost || parsed.fromIp) && hasTime) return 'high'
  if ((parsed.byHost || parsed.fromHost) && (hasTime || parsed.fromIp)) return 'medium'
  return 'low'
}

const isIpLiteral = (host: string) => parseIp(host) !== undefined || /^\[.*\]$/.test(host)

function describeIp(ip: IpInfo): string {
  return `${ip.ip} (${ip.classification}: ${IP_CLASS_DESCRIPTIONS[ip.classification]})`
}

export function analyseRouting(message: Pick<EmailMessage, 'headers'>, options: Pick<AnalysisOptions, 'trustBoundary' | 'now'>): RoutingAnalysis {
  const boundary = options.trustBoundary
  const received = getHeaders(message, 'received')
  const parsedTop = received.map(header => parseReceived(header.value))
  const trustTop = hopTrustFor(parsedTop, boundary)
  const warnings: RoutingWarning[] = []
  const nowMs = Date.parse(options.now ?? new Date().toISOString())

  // Chronological order: bottom (last header) is the oldest hop.
  const count = received.length
  const hops: ReceivedHop[] = []
  for (let i = count - 1; i >= 0; i--) {
    const parsed = parsedTop[i]
    const hopNumber = count - i
    const hopWarnings: string[] = [...parsed.notes]
    if (!parsed.byHost && !parsed.fromHost && !parsed.fromIp) {
      hopWarnings.push('No "from" or "by" clause could be recognised.')
      warnings.push({ code: 'unparseable-hop', message: `Hop ${hopNumber}: the Received header could not be interpreted (no recognised "from" or "by" clause).`, hopNumbers: [hopNumber] })
    }
    if (!parsed.timestamp?.valid) {
      const text = parsed.timestamp ? `the timestamp "${parsed.timestamp.raw}" could not be parsed` : 'no timestamp was found after ";"'
      hopWarnings.push(`Timestamp missing or invalid: ${text}.`)
      warnings.push({ code: 'missing-timestamp', message: `Hop ${hopNumber}: ${text}.`, hopNumbers: [hopNumber] })
    } else if (Number.isFinite(nowMs) && parsed.timestamp.iso && Date.parse(parsed.timestamp.iso) - nowMs > FUTURE_TOLERANCE_SECONDS * 1000) {
      hopWarnings.push('Timestamp is in the future relative to the analysis time.')
      warnings.push({ code: 'future-timestamp', message: `Hop ${hopNumber}: timestamp ${parsed.timestamp.iso} is in the future.`, hopNumbers: [hopNumber] })
    }
    for (const ip of [parsed.fromIp, parsed.byIp]) {
      if (!ip) continue
      if (PRIVATE_LIKE.has(ip.classification)) {
        hopWarnings.push(`Address ${describeIp(ip)}`)
        warnings.push({ code: 'private-ip', message: `Hop ${hopNumber}: ${describeIp(ip)} Internal relays commonly use such addresses; it is not by itself suspicious.`, hopNumbers: [hopNumber] })
      } else if (ip.classification === 'documentation') {
        hopWarnings.push(`Address ${ip.ip} is in a documentation range, as used in synthetic examples; it would not appear in real traffic.`)
      }
    }
    if (parsed.helo && parsed.reverseDns && !isIpLiteral(parsed.helo)) {
      const heloOrg = organizationalDomainFromPsl(parsed.helo) ?? parsed.helo.toLowerCase()
      const rdnsOrg = organizationalDomainFromPsl(parsed.reverseDns) ?? parsed.reverseDns.toLowerCase()
      if (heloOrg !== rdnsOrg) {
        const text = `HELO/EHLO name "${parsed.helo}" belongs to a different domain than the reverse DNS name "${parsed.reverseDns}".`
        hopWarnings.push(text)
        warnings.push({ code: 'hostname-mismatch', message: `Hop ${hopNumber}: ${text} Misconfigured servers also cause this.`, hopNumbers: [hopNumber] })
      }
    }
    if (parsed.notes.some(note => note.includes('may be forged'))) {
      warnings.push({ code: 'hostname-mismatch', message: `Hop ${hopNumber}: the receiving server reported that the sender's reverse DNS "may be forged".`, hopNumbers: [hopNumber] })
    }
    hops.push({
      headerIndex: received[i].index,
      hopNumber,
      raw: received[i].raw,
      fromHost: parsed.fromHost,
      helo: parsed.helo,
      reverseDns: parsed.reverseDns,
      fromIp: parsed.fromIp,
      byHost: parsed.byHost,
      byIp: parsed.byIp,
      protocol: parsed.protocol,
      tls: parsed.tls,
      id: parsed.id,
      for: parsed.for,
      timestamp: parsed.timestamp,
      confidence: confidenceFor(parsed),
      trust: trustTop[i],
      warnings: hopWarnings,
    })
  }

  // Delays between consecutive hops with valid timestamps.
  let previous: ReceivedHop | undefined
  for (const hop of hops) {
    const time = hop.timestamp?.valid && hop.timestamp.iso ? Date.parse(hop.timestamp.iso) : NaN
    if (!Number.isFinite(time)) continue
    if (previous?.timestamp?.iso) {
      const delay = Math.round((time - Date.parse(previous.timestamp.iso)) / 1000)
      hop.delaySeconds = delay
      if (delay < -CLOCK_SKEW_TOLERANCE_SECONDS) {
        hop.warnings.push(`Timestamp is ${formatDuration(-delay)} earlier than the previous hop.`)
        warnings.push({ code: 'timestamp-order', message: `Hop ${hop.hopNumber} is timestamped ${formatDuration(-delay)} before hop ${previous.hopNumber}. Clock differences can cause this, but inserted or altered headers can too.`, hopNumbers: [previous.hopNumber, hop.hopNumber] })
      } else if (delay > LARGE_DELAY_SECONDS) {
        hop.warnings.push(`Delay of ${formatDuration(delay)} since the previous hop.`)
        warnings.push({ code: 'large-delay', message: `Delay of ${formatDuration(delay)} between hop ${previous.hopNumber} and hop ${hop.hopNumber}. Queues, greylisting, retries or incorrect clocks are common causes.`, hopNumbers: [previous.hopNumber, hop.hopNumber] })
      }
    }
    previous = hop
  }

  if (count === 0) {
    warnings.push({ code: 'no-received', message: 'No Received headers are present, so the delivery route cannot be reconstructed. This is normal for pasted partial headers, drafts or some exported formats.', hopNumbers: [] })
  } else if (count > MAX_EXPECTED_HOPS) {
    warnings.push({ code: 'unexpected-pattern', message: `${count} Received headers is unusually many and may indicate a mail loop or long relay chain.`, hopNumbers: [] })
  }

  const timed = hops.filter(hop => hop.timestamp?.valid && hop.timestamp.iso)
  const totalTransitSeconds = timed.length >= 2
    ? Math.round((Date.parse(timed[timed.length - 1].timestamp!.iso!) - Date.parse(timed[0].timestamp!.iso!)) / 1000)
    : undefined

  const originatingHop = findOriginatingHop(hops)
  const explanation = trustExplanation(boundary, hops)
  return {
    hops,
    trustBoundary: { ...boundary, explanation },
    warnings,
    totalTransitSeconds,
    textDescription: describeRoute(hops, originatingHop),
    originatingHop,
    limitations: [...ROUTING_LIMITATIONS],
    relatedHeaders: relatedHeaders(message),
  }
}

const INTERNAL = new Set(['private', 'loopback', 'link-local', 'shared', 'unique-local', 'unspecified'])

/**
 * Likely external origin:
 * - With a trust boundary: the oldest trusted hop; its "from" part names the system that
 *   handed the message to trusted infrastructure (confidence medium).
 * - Without one: the newest hop whose source IP is not internal (heuristic, confidence low).
 */
export function findOriginatingHop(hops: ReceivedHop[]): OriginatingHop | undefined {
  const trusted = hops.filter(hop => hop.trust === 'trusted')
  if (trusted.length) {
    const hop = trusted[0]
    return {
      hopNumber: hop.hopNumber,
      host: hop.reverseDns ?? hop.fromHost,
      ip: hop.fromIp,
      basis: 'trust-boundary',
      confidence: hop.fromIp ? 'medium' : 'low',
      explanation: `Hop ${hop.hopNumber} is the oldest hop recorded by trusted infrastructure (${hop.byHost ?? 'unknown host'}); the system it received the message from is the most reliable indication of the external sender. Everything older than this hop could have been supplied by the sender.`,
    }
  }
  for (let i = hops.length - 1; i >= 0; i--) {
    const hop = hops[i]
    if (hop.fromIp && !INTERNAL.has(hop.fromIp.classification)) {
      return {
        hopNumber: hop.hopNumber,
        host: hop.reverseDns ?? hop.fromHost,
        ip: hop.fromIp,
        basis: 'heuristic',
        confidence: 'low',
        explanation: `No trust boundary is configured. Hop ${hop.hopNumber} is the newest hop whose source address is not an internal address, which usually marks the hand-over into the recipient's infrastructure. This is a best guess: the headers have not been validated and could be forged.`,
      }
    }
  }
  return undefined
}

function trustExplanation(boundary: TrustBoundary, hops: ReceivedHop[]): string {
  const trusted = hops.filter(hop => hop.trust === 'trusted').length
  if (boundary.trustedTopHops === 0 && boundary.trustedHostSuffixes.length === 0) {
    return 'No trust boundary is configured, so every Received header is treated as unverified. Headers added by your own receiving servers are usually reliable; earlier headers may have been written by the sender.'
  }
  const parts = []
  if (boundary.trustedTopHops > 0) parts.push(`the top ${boundary.trustedTopHops} Received header(s)`)
  if (boundary.trustedHostSuffixes.length) parts.push(`headers written by hosts ending in ${boundary.trustedHostSuffixes.join(', ')}`)
  return `Trusted: ${parts.join(' and ')}, as long as they form a continuous block from the top. ${trusted} hop(s) are inside the boundary; hops below it are untrusted because they may have been supplied by the sender.`
}

function describeRoute(hops: ReceivedHop[], origin: OriginatingHop | undefined): string {
  if (!hops.length) return 'No Received headers are present, so no route can be reconstructed.'
  const lines = [`Reconstructed route, oldest hop first (${hops.length} hop${hops.length === 1 ? '' : 's'}):`]
  for (const hop of hops) {
    const from = [hop.fromHost, hop.fromIp ? `[${hop.fromIp.ip}]` : undefined].filter(Boolean).join(' ') || 'an unidentified system'
    const by = [hop.byHost, hop.byIp ? `[${hop.byIp.ip}]` : undefined].filter(Boolean).join(' ') || 'an unidentified system'
    const parts = [`Hop ${hop.hopNumber}: from ${from} to ${by}`]
    if (hop.protocol) parts.push(`using ${hop.protocol}`)
    if (hop.timestamp?.valid) parts.push(`at ${hop.timestamp.iso}`)
    if (hop.delaySeconds !== undefined) parts.push(`(${formatDuration(hop.delaySeconds)} after the previous hop)`)
    parts.push(`- trust: ${hop.trust}, parsing confidence: ${hop.confidence}.`)
    lines.push(parts.join(' '))
  }
  if (origin) lines.push(`Likely entry point into the receiving infrastructure: hop ${origin.hopNumber} (${origin.basis === 'trust-boundary' ? 'based on the trust boundary' : 'heuristic, low confidence'}).`)
  lines.push('This route is reconstructed from header text only and is not the complete physical path; headers below the trust boundary may be forged.')
  return lines.join('\n')
}

function relatedHeaders(message: Pick<EmailMessage, 'headers'>): RelatedRoutingHeader[] {
  const result: RelatedRoutingHeader[] = []
  for (const header of message.headers) {
    const note = RELATED_HEADERS[header.key]
    if (!note) continue
    const ips = (header.value.match(/\[?[0-9A-Fa-f:.]{3,}\]?/g) ?? [])
      .map(token => parseIp(token))
      .filter((ip): ip is IpInfo => ip !== undefined)
    result.push({ name: header.name, value: header.value, ips, note })
  }
  return result
}
