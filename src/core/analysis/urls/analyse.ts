import type { EmailMessage } from '../../email/models/email'
import { parseIp } from '../../../utils/ip'
import { RULES } from '../rules'
import type { RuleId } from '../rules'
import { compareLookalike, domainParts, embeddedDomain, homographCheck, looksLikeDomain } from '../domains'
import type { AnalysedUrl, Indicator, IpInfo, Severity, UrlAnalysis, UrlOccurrence } from '../types'
import { extractUrls, extractUrlsFromText } from './extract'
import { shortenerFor } from './shorteners'

/** Hostnames with at least this many labels before the registrable domain are reported. */
export const EXCESSIVE_SUBDOMAIN_LABELS = 4
/** Query parameter names commonly used for open redirects. */
export const REDIRECT_PARAMETERS = ['url', 'redirect', 'redirect_uri', 'redirect_url', 'next', 'u', 'target', 'dest', 'destination', 'return', 'returnurl', 'return_url', 'continue', 'goto', 'link', 'r']
export const DANGEROUS_SCHEMES = ['javascript', 'data', 'vbscript', 'file']
const WEB_SCHEMES = ['http', 'https']
const CREDENTIAL_WORDS = /(?:log-?in|sign-?in|sign-?on|verify|verification|account|password|passwd|credential|auth|secure|update|unlock|wallet|sso|banking|confirm)/i

export interface UrlAnalysisOptions {
  maxUrls: number
  /** Domains the message claims to come from (e.g. From domain), used for misleading-hostname checks. */
  referenceDomains?: string[]
}

function indicator(ruleId: RuleId, explanation: string, severity: Severity = RULES[ruleId].defaultSeverity, label: string = RULES[ruleId].title): Indicator {
  return { ruleId, label, severity, explanation }
}

/** True when path or query contains words typical of credential-harvesting pages (used for MITRE/escalation only). */
export function looksCredentialRelated(url: AnalysedUrl): boolean {
  if (!url.normalised) return false
  try {
    const parsed = new URL(url.normalised)
    return CREDENTIAL_WORDS.test(parsed.pathname + parsed.search) || CREDENTIAL_WORDS.test(url.hostname ?? '')
  } catch {
    return false
  }
}

function rawAuthority(original: string): string | undefined {
  const match = /^(?:[a-z][a-z0-9+.-]*:)?[\\/]{2}([^/?#\\]*)/i.exec(original.trim())
  return match?.[1]
}

/** Detects integer, hexadecimal or octal IPv4 notations such as 3221225985 or 0xC0.0x00.0x02.0x01. */
function isObfuscatedIpv4(host: string): boolean {
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) return true
  const parts = host.split('.')
  return parts.length > 1 && parts.length <= 4 && parts.every(p => /^(?:0x[0-9a-f]*|[0-7]+|\d+)$/i.test(p)) && parts.some(p => /^0x/i.test(p) || (/^0\d/.test(p)))
}

function hasSuspiciousEncoding(original: string, authority: string | undefined): string | undefined {
  if (authority?.includes('%')) return 'The hostname part contains percent-encoded characters, which hides the real destination from casual inspection.'
  if (/%25[0-9a-f]{2}/i.test(original)) return 'The URL contains double percent-encoding (%25..), a common filter-evasion technique.'
  const unreserved = [...original.matchAll(/%([0-9a-f]{2})/gi)].filter(m => /[A-Za-z0-9._~-]/.test(String.fromCharCode(parseInt(m[1], 16))))
  if (unreserved.length) return `The URL percent-encodes ${unreserved.length} ordinary character(s) (e.g. ${unreserved[0][0]}) that never need encoding, which can disguise words or domains.`
  const encoded = original.match(/%[0-9a-f]{2}/gi)?.length ?? 0
  if (encoded >= 10) return `The URL contains ${encoded} percent-encoded characters; heavy encoding can hide the true content.`
  if (original.includes('\\')) return 'The URL contains backslashes, which some browsers treat as slashes and which can confuse filters.'
  return undefined
}

function displayedHost(anchorText: string): string | undefined {
  const urlInText = extractUrlsFromText(anchorText)[0]
  if (urlInText) {
    try {
      return new URL(/^www\./i.test(urlInText) ? `http://${urlInText}` : urlInText).hostname
    } catch {
      return undefined
    }
  }
  for (const token of anchorText.split(/[\s<>()[\]"',;]+/)) {
    const candidate = token.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '').toLowerCase()
    if (candidate.includes('@')) continue
    if (looksLikeDomain(candidate)) return candidate
  }
  return undefined
}

function sameDestination(displayed: string, actual: string): boolean {
  const a = domainParts(displayed)
  const b = domainParts(actual)
  if (!a || !b) return displayed === actual
  return (a.registrableDomain ?? a.hostname) === (b.registrableDomain ?? b.hostname)
}

/**
 * Analyses one URL without visiting it. Indicator rules (deterministic):
 * - urls.dangerous-scheme: javascript:, data:, vbscript:, file: (data:image/... in an <img> is low).
 * - urls.non-web-scheme: any other non-http(s) scheme (mailto:, tel:, ftp:, ...).
 * - urls.insecure-http: explicit http:// (not applied to bare www. text).
 * - urls.userinfo: an "@" in the authority (user information before the host).
 * - urls.ip-host: IPv4/IPv6 literal host, including integer/hex/octal IPv4 notations.
 * - urls.punycode: internationalised hostname (Punycode or non-ASCII).
 * - urls.confusable: mixed scripts or a whole-script confusable label.
 * - urls.shortener: host in the local shortener list.
 * - urls.unusual-port: an explicit non-default port.
 * - urls.excessive-subdomains: >= EXCESSIVE_SUBDOMAIN_LABELS labels before the registrable domain.
 * - urls.misleading-hostname: subdomain embeds another domain, contains the label of a reference
 *   domain while registered elsewhere, or the registrable domain looks like a reference domain.
 * - urls.redirect-parameter: redirect-style parameter (or any parameter) carrying an http(s) URL.
 * - urls.encoded-characters: unnecessary/double percent-encoding, encoded host, or backslashes.
 * - urls.anchor-mismatch: link text shows a URL/domain whose registrable domain differs from the href.
 */
export function analyseUrl(original: string, occurrences: UrlOccurrence[], id: string, options: Pick<UrlAnalysisOptions, 'referenceDomains'> = {}): AnalysedUrl {
  const trimmed = original.trim()
  const indicators: Indicator[] = []
  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed)
  const impliedHttp = !schemeMatch && /^www\./i.test(trimmed)
  const scheme = schemeMatch ? schemeMatch[1].toLowerCase() : impliedHttp ? 'http' : trimmed.startsWith('//') ? 'https' : ''
  const result: AnalysedUrl = {
    id, original, scheme, punycode: false, internationalised: false, confusables: [], hasUserInfo: false,
    occurrences, indicators, explanation: '',
  }

  if (DANGEROUS_SCHEMES.includes(scheme)) {
    const embeddedImage = scheme === 'data' && /^data:image\//i.test(trimmed) && occurrences.every(o => o.element === 'img')
    indicators.push(indicator('urls.dangerous-scheme', scheme === 'data'
      ? 'data: URLs embed content directly in the link and are used to open fake login pages that have no web address to check.'
      : `${scheme}: links can run code or open local files instead of navigating to a website.`, embeddedImage ? 'low' : undefined))
    result.explanation = summarise(result)
    return result
  }
  if (scheme && !WEB_SCHEMES.includes(scheme)) {
    indicators.push(indicator('urls.non-web-scheme', `The ${scheme}: scheme opens another application (for example a mail client or phone dialler) rather than a web page.`))
    if (scheme === 'mailto') {
      const address = decodeURIComponent(trimmed.slice(7).split('?')[0] ?? '')
      const domain = address.includes('@') ? address.slice(address.lastIndexOf('@') + 1).toLowerCase() : undefined
      if (domain) {
        const parts = domainParts(domain)
        result.hostname = domain
        result.registrableDomain = parts?.registrableDomain
        result.publicSuffix = parts?.publicSuffix
      }
    }
    if (scheme !== 'ftp') {
      result.explanation = summarise(result)
      return result
    }
  }

  let url: URL
  try {
    url = new URL(impliedHttp ? `http://${trimmed}` : trimmed.startsWith('//') ? `https:${trimmed}` : trimmed)
  } catch {
    result.parseError = 'The URL could not be parsed; browsers may interpret it unpredictably.'
    result.explanation = summarise(result)
    return result
  }
  result.normalised = url.href
  const authority = rawAuthority(impliedHttp ? `//${trimmed}` : trimmed)
  if (scheme === 'http' && !impliedHttp) indicators.push(indicator('urls.insecure-http', 'The link uses unencrypted HTTP, so the connection and any data entered could be observed or altered in transit.'))

  if (authority?.includes('@') || url.username || url.password) {
    result.hasUserInfo = true
    const shown = authority ? authority.slice(0, authority.lastIndexOf('@')) : url.username
    indicators.push(indicator('urls.userinfo', `Text before "@" ("${shown.slice(0, 80)}") is user information, not the destination. The browser actually connects to ${url.hostname}. This is used to make links look as if they lead to a trusted site.`))
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  result.hostname = hostname
  if (url.port) {
    result.port = url.port
    indicators.push(indicator('urls.unusual-port', `The link specifies port ${url.port}, which is not the default for ${scheme}. Legitimate public websites rarely need this.`))
  }

  const rawHost = authority ? authority.slice(authority.lastIndexOf('@') + 1).replace(/:\d*$/, '').replace(/^\[|\]$/g, '') : hostname
  const ip: IpInfo | undefined = parseIp(hostname)
  if (ip) {
    result.ip = ip
    const obfuscated = ip.version === 4 && isObfuscatedIpv4(rawHost) ? ` It is written in an obfuscated numeric form ("${rawHost}"), which browsers still resolve to ${ip.ip}.` : ''
    indicators.push(indicator('urls.ip-host', `The link points directly to the IP address ${ip.ip} (${ip.classification}) instead of a domain name, so there is no domain reputation or ownership to check.${obfuscated}`))
  } else if (hostname) {
    const homograph = homographCheck(hostname)
    result.asciiHostname = homograph.ascii
    result.unicodeHostname = homograph.unicode
    result.punycode = homograph.punycode
    result.internationalised = homograph.internationalised || homograph.punycode
    result.confusables = homograph.confusables
    if (result.internationalised) {
      indicators.push(indicator('urls.punycode', `The hostname is internationalised: shown as ${homograph.unicode}, transmitted as ${homograph.ascii}. Internationalised domains are legitimate for many languages${homograph.lookalikeRisk ? '' : ' and no look-alike characters were found'}.`))
    }
    if (homograph.lookalikeRisk) {
      const detail = homograph.confusables.map(c => `${c.character} (${c.codePoint}) looks like "${c.resembles}"`).join(', ')
      indicators.push(indicator('urls.confusable', `${homograph.mixedScript ? `The hostname mixes scripts (${homograph.scripts.join(', ')}).` : 'A label consists of characters that imitate Latin letters.'}${detail ? ` ${detail}.` : ''} This is a homograph technique for imitating a known domain.`))
    }
    const parts = domainParts(hostname)
    result.registrableDomain = parts?.registrableDomain
    result.publicSuffix = parts?.publicSuffix
    const shortener = shortenerFor(hostname)
    if (shortener) {
      result.shortener = shortener
      indicators.push(indicator('urls.shortener', `${shortener} is a URL-shortening service. The final destination is hidden and unknown until investigated separately; MailTrace does not expand short links.`))
    }
    const subLabels = parts?.subdomain ? parts.subdomain.split('.').length : 0
    if (subLabels >= EXCESSIVE_SUBDOMAIN_LABELS) {
      indicators.push(indicator('urls.excessive-subdomains', `The hostname has ${subLabels} labels before the registrable domain ${parts?.registrableDomain}. Long hostnames can push the real domain out of view on small screens.`))
    }
    const misleading = misleadingReason(hostname, parts, options.referenceDomains ?? [])
    if (misleading) indicators.push(indicator('urls.misleading-hostname', misleading))
  }

  const redirects: string[] = []
  for (const [name, value] of url.searchParams) {
    const isRedirectName = REDIRECT_PARAMETERS.includes(name.toLowerCase())
    if (/^(?:https?:)?\/\//i.test(value.trim()) && (isRedirectName || /^https?:/i.test(value.trim()))) redirects.push(`${name}=${value.slice(0, 120)}`)
  }
  if (redirects.length) {
    indicators.push(indicator('urls.redirect-parameter', `The query contains an embedded destination (${redirects.join('; ')}). The visible domain may simply forward the visitor elsewhere (an open redirect).`))
  }
  const encoding = hasSuspiciousEncoding(trimmed, authority)
  if (encoding) indicators.push(indicator('urls.encoded-characters', encoding))

  for (const occurrence of occurrences) {
    if (!occurrence.anchorText || result.anchorMismatch) continue
    const shown = displayedHost(occurrence.anchorText)
    if (shown && hostname && !sameDestination(shown, hostname)) {
      result.anchorMismatch = { displayed: shown, actual: hostname }
      indicators.push(indicator('urls.anchor-mismatch', `The visible link text shows "${shown}" but the link actually leads to ${hostname}. Recipients trust what they read, not the hidden destination.`))
    }
  }

  result.explanation = summarise(result)
  return result
}

function misleadingReason(hostname: string, parts: ReturnType<typeof domainParts>, references: string[]): string | undefined {
  const embedded = embeddedDomain(hostname)
  if (embedded) return `The hostname contains "${embedded}" but is actually registered under ${parts?.registrableDomain}. Placing a familiar domain at the start of a hostname is a common deception.`
  for (const reference of references) {
    const ref = domainParts(reference)
    if (!ref?.label || !ref.registrableDomain || ref.registrableDomain === parts?.registrableDomain) continue
    if (ref.label.length >= 4 && parts?.subdomain?.split('.').some(label => label === ref.label || label.split('-').includes(ref.label!) || label.startsWith(`${ref.label}-`))) {
      return `The subdomain uses the name "${ref.label}" (from ${ref.registrableDomain}) but the link is registered under ${parts.registrableDomain}.`
    }
    const lookalike = parts?.registrableDomain ? compareLookalike(parts.registrableDomain, ref.registrableDomain) : undefined
    if (lookalike) return `The registrable domain ${lookalike.candidate} resembles ${lookalike.reference}. ${lookalike.explanation}`
  }
  return undefined
}

function summarise(url: AnalysedUrl): string {
  if (url.parseError) return url.parseError
  const base = url.indicators.length
    ? `${url.indicators.length} indicator${url.indicators.length === 1 ? '' : 's'}: ${url.indicators.map(i => i.label.toLowerCase()).join('; ')}.`
    : 'No notable characteristics were found by the offline checks.'
  return `${base} MailTrace has not visited this URL; its content and final destination are unknown.`
}

export function analyseUrls(message: Pick<EmailMessage, 'headers' | 'body'>, options: UrlAnalysisOptions): UrlAnalysis {
  const extraction = extractUrls(message, options.maxUrls)
  const urls = extraction.urls.map((item, index) => analyseUrl(item.url, item.occurrences, `url-${index + 1}`, options))
  return { urls, totalOccurrences: extraction.totalOccurrences, limitReached: extraction.limitReached, sourcesScanned: extraction.sourcesScanned }
}
