import type { DnsQueryFn } from '../../dns/cache'
import type { DnsResponse } from '../../dns/types'
import type { IpInfo } from '../types'
import { normaliseQueryName, reverseName } from '../../dns/name'
import { ipInCidr, parseIPv6, parseIp } from '../../../utils/ip'
import { expandDomainSpec, usesMailboxMacro } from './macro'
import { isSpfRecord, parseSpfRecord, type SpfMechanism, type SpfQualifier } from './record'

export type SpfResult = 'none' | 'neutral' | 'pass' | 'fail' | 'softfail' | 'temperror' | 'permerror' | 'unknown'

export interface SpfTraceStep {
  /** Include/redirect nesting depth (0 = the evaluated domain). */
  depth: number
  domain: string
  term: string
  outcome: string
}

export interface SpfCheckInput {
  /** SMTP client IP address. */
  ip: string
  /** <domain>: the MAIL FROM domain, or the HELO domain for a null reverse-path. */
  domain: string
  /** <sender>: MAIL FROM address, or postmaster@helo for a null reverse-path. */
  sender: string
  helo?: string
  protectMailbox?: boolean
}

export interface SpfEvaluation {
  result: SpfResult
  explanation: string
  domain: string
  record?: string
  matchedTerm?: string
  trace: SpfTraceStep[]
  dnsLookups: number
  voidLookups: number
}

export interface SpfLimits {
  maxDnsLookups: number
  maxVoidLookups: number
}

export const DEFAULT_SPF_LIMITS: SpfLimits = { maxDnsLookups: 10, maxVoidLookups: 2 }

class SpfAbort extends Error {
  readonly result: 'permerror' | 'temperror' | 'unknown'
  constructor(result: 'permerror' | 'temperror' | 'unknown', message: string) {
    super(message)
    this.result = result
  }
}

interface Context {
  ip: IpInfo
  sender: string
  helo?: string
  protectMailbox?: boolean
  query: DnsQueryFn
  limits: SpfLimits
  lookups: number
  voids: number
  trace: SpfTraceStep[]
}

interface InnerResult {
  result: SpfResult
  explanation: string
  record?: string
  matchedTerm?: string
}

const QUALIFIER_RESULT: Record<SpfQualifier, SpfResult> = { '+': 'pass', '-': 'fail', '~': 'softfail', '?': 'neutral' }

const isTransientFailure = (response: DnsResponse) => response.status === 'SERVFAIL' || response.status === 'ERROR' || response.status === 'REFUSED'
const isVoid = (response: DnsResponse) => response.status === 'NXDOMAIN' || (response.status === 'NOERROR' && response.answers.length === 0)

function describeDnsFailure(name: string, response: DnsResponse): string {
  return `DNS lookup for ${name} failed (${response.status}${response.error ? `: ${response.error}` : ''}).`
}

function countLookup(ctx: Context, term: string) {
  ctx.lookups++
  if (ctx.lookups > ctx.limits.maxDnsLookups) {
    throw new SpfAbort('permerror', `More than ${ctx.limits.maxDnsLookups} DNS-querying terms were needed (limit reached at "${term}"; RFC 7208 section 4.6.4).`)
  }
}

function countVoid(ctx: Context, name: string) {
  ctx.voids++
  if (ctx.voids > ctx.limits.maxVoidLookups) {
    throw new SpfAbort('permerror', `More than ${ctx.limits.maxVoidLookups} DNS lookups returned no records (void lookup limit; last: ${name}).`)
  }
}

/** Single lookup for a/mx/exists/include/redirect targets, with void accounting and temperror mapping. */
async function lookup(ctx: Context, name: string, type: 'A' | 'AAAA' | 'MX' | 'TXT'): Promise<DnsResponse> {
  const response = await ctx.query(name, type)
  if (isTransientFailure(response)) throw new SpfAbort('temperror', describeDnsFailure(`${name} ${type}`, response))
  if (isVoid(response)) countVoid(ctx, name)
  return response
}

function addressMatches(ctx: Context, addresses: string[], mechanism: SpfMechanism): boolean {
  const prefix = ctx.ip.version === 4 ? mechanism.cidr4 ?? 32 : mechanism.cidr6 ?? 128
  return addresses.some(address => ipInCidr(ctx.ip.ip, address, prefix))
}

function isValidTarget(domain: string): boolean {
  const normalised = normaliseQueryName(domain)
  return normalised !== undefined && normalised.includes('.')
}

function expandTarget(ctx: Context, spec: string, domain: string): string {
  if (ctx.protectMailbox && usesMailboxMacro(spec)) {
    throw new SpfAbort('unknown', 'An SPF macro was skipped because its DNS query could disclose the sender mailbox.')
  }
  return expandDomainSpec(spec, { sender: ctx.sender, domain, ip: ctx.ip, helo: ctx.helo })
}

async function matchMechanism(ctx: Context, mechanism: SpfMechanism, domain: string, depth: number): Promise<{ match: boolean; note: string }> {
  const target = mechanism.domainSpec ? expandTarget(ctx, mechanism.domainSpec, domain) : domain
  const addressType = ctx.ip.version === 4 ? 'A' : 'AAAA'

  switch (mechanism.name) {
    case 'all':
      return { match: true, note: 'matches every client' }
    case 'ip4':
    case 'ip6': {
      if ((mechanism.name === 'ip4') !== (ctx.ip.version === 4)) return { match: false, note: 'address family differs from the client IP' }
      const prefix = mechanism.name === 'ip4' ? mechanism.cidr4 ?? 32 : mechanism.cidr6 ?? 128
      const match = ipInCidr(ctx.ip.ip, mechanism.network ?? '', prefix)
      return { match, note: match ? `${ctx.ip.ip} is inside ${mechanism.network}/${prefix}` : `${ctx.ip.ip} is outside ${mechanism.network}/${prefix}` }
    }
    case 'a': {
      countLookup(ctx, mechanism.raw)
      if (!isValidTarget(target)) return { match: false, note: `"${target}" is not a valid domain` }
      const response = await lookup(ctx, target, addressType)
      const addresses = response.answers.map(answer => answer.data)
      const match = addressMatches(ctx, addresses, mechanism)
      return { match, note: `${target} ${addressType}: ${addresses.join(', ') || 'no records'}` }
    }
    case 'mx': {
      countLookup(ctx, mechanism.raw)
      if (!isValidTarget(target)) return { match: false, note: `"${target}" is not a valid domain` }
      const response = await lookup(ctx, target, 'MX')
      const exchanges = response.answers
        .map(answer => answer.data.trim().split(/\s+/).pop()?.replace(/\.$/, '') ?? '')
        .filter(host => host && host !== '.')
      if (exchanges.length > 10) throw new SpfAbort('permerror', `${target} has more than 10 MX records (RFC 7208 section 4.6.4).`)
      for (const exchange of exchanges) {
        const addresses = await ctx.query(exchange, addressType)
        if (isTransientFailure(addresses)) throw new SpfAbort('temperror', describeDnsFailure(`${exchange} ${addressType}`, addresses))
        if (addressMatches(ctx, addresses.answers.map(answer => answer.data), mechanism)) {
          return { match: true, note: `MX host ${exchange} has a matching address` }
        }
      }
      return { match: false, note: `MX hosts: ${exchanges.join(', ') || 'none'}` }
    }
    case 'ptr': {
      countLookup(ctx, mechanism.raw)
      const reverse = reverseName(ctx.ip.ip)
      if (!reverse) return { match: false, note: 'could not build reverse name' }
      const response = await ctx.query(reverse, 'PTR')
      // RFC 7208 section 5.5: DNS errors during the PTR lookup simply make the mechanism not match.
      if (response.status !== 'NOERROR') {
        if (response.status === 'NXDOMAIN') countVoid(ctx, reverse)
        return { match: false, note: `PTR lookup returned ${response.status}` }
      }
      if (response.answers.length === 0) countVoid(ctx, reverse)
      const wanted = target.toLowerCase()
      for (const answer of response.answers.slice(0, 10)) {
        const name = answer.data.toLowerCase().replace(/\.$/, '')
        const forward = await ctx.query(name, addressType)
        if (forward.status !== 'NOERROR') continue
        const validated = forward.answers.some(address => ipInCidr(ctx.ip.ip, address.data, ctx.ip.version === 4 ? 32 : 128))
        if (validated && (name === wanted || name.endsWith(`.${wanted}`))) {
          return { match: true, note: `validated PTR name ${name} is within ${wanted} (ptr is discouraged by RFC 7208)` }
        }
      }
      return { match: false, note: `no validated PTR name within ${wanted} (ptr is discouraged by RFC 7208)` }
    }
    case 'exists': {
      countLookup(ctx, mechanism.raw)
      if (!isValidTarget(target)) return { match: false, note: `"${target}" is not a valid domain` }
      // exists always uses an A query, even for IPv6 clients.
      const response = await lookup(ctx, target, 'A')
      return { match: response.answers.length > 0, note: `${target} A: ${response.answers.length} record(s)` }
    }
    case 'include': {
      countLookup(ctx, mechanism.raw)
      const nested = await checkHostInner(ctx, target, depth + 1)
      switch (nested.result) {
        case 'pass': return { match: true, note: `included ${target} returned pass` }
        case 'fail':
        case 'softfail':
        case 'neutral': return { match: false, note: `included ${target} returned ${nested.result}` }
        case 'temperror': throw new SpfAbort('temperror', `include:${target} → ${nested.explanation}`)
        case 'none': throw new SpfAbort('permerror', `include:${target} has no SPF record (an include target must publish one).`)
        default: throw new SpfAbort('permerror', `include:${target} → ${nested.explanation}`)
      }
    }
  }
}

async function fetchRecord(ctx: Context, domain: string): Promise<{ record?: string; none?: string }> {
  const response = await ctx.query(domain, 'TXT')
  if (response.status === 'NXDOMAIN') return { none: `${domain} does not exist (NXDOMAIN).` }
  if (isTransientFailure(response)) throw new SpfAbort('temperror', describeDnsFailure(`${domain} TXT`, response))
  const records = response.answers.map(answer => answer.data).filter(isSpfRecord)
  if (records.length === 0) return { none: `${domain} publishes no SPF record.` }
  if (records.length > 1) throw new SpfAbort('permerror', `${domain} publishes ${records.length} SPF records; exactly one is allowed (RFC 7208 section 4.5).`)
  return { record: records[0] }
}

async function checkHostInner(ctx: Context, domain: string, depth: number): Promise<InnerResult> {
  if (!isValidTarget(domain)) {
    ctx.trace.push({ depth, domain, term: '(domain)', outcome: 'not a valid multi-label domain name → none' })
    return { result: 'none', explanation: `"${domain}" is not a valid multi-label domain name.` }
  }
  try {
    const { record, none } = await fetchRecord(ctx, domain)
    if (!record) {
      ctx.trace.push({ depth, domain, term: '(record)', outcome: none ?? 'no record' })
      return { result: 'none', explanation: none ?? 'No SPF record.' }
    }
    ctx.trace.push({ depth, domain, term: '(record)', outcome: record })
    const parsed = parseSpfRecord(record)
    if (parsed.error) {
      ctx.trace.push({ depth, domain, term: '(syntax)', outcome: parsed.error })
      return { result: 'permerror', explanation: `Syntax error in the SPF record of ${domain}: ${parsed.error}`, record }
    }
    for (const mechanism of parsed.mechanisms) {
      const { match, note } = await matchMechanism(ctx, mechanism, domain, depth)
      ctx.trace.push({ depth, domain, term: mechanism.raw, outcome: `${match ? 'match' : 'no match'} – ${note}` })
      if (match) {
        const result = QUALIFIER_RESULT[mechanism.qualifier]
        return { result, explanation: `The ${domain} record matched "${mechanism.raw}", giving ${result}.`, record, matchedTerm: mechanism.raw }
      }
    }
    if (parsed.redirect) {
      countLookup(ctx, `redirect=${parsed.redirect}`)
      const target = expandTarget(ctx, parsed.redirect, domain)
      ctx.trace.push({ depth, domain, term: `redirect=${parsed.redirect}`, outcome: `following redirect to ${target}` })
      const redirected = await checkHostInner(ctx, target, depth + 1)
      if (redirected.result === 'none') {
        return { result: 'permerror', explanation: `redirect target ${target} has no SPF record (RFC 7208 section 6.1).`, record }
      }
      return { ...redirected, explanation: `Via redirect to ${target}: ${redirected.explanation}` }
    }
    return { result: 'neutral', explanation: `No mechanism in the ${domain} record matched and there is no redirect; the default result is neutral.`, record }
  } catch (error) {
    if (error instanceof SpfAbort) {
      if (depth > 0) throw error
      ctx.trace.push({ depth, domain, term: '(abort)', outcome: `${error.result}: ${error.message}` })
      return { result: error.result, explanation: error.message }
    }
    throw error
  }
}

/** Normalises IPv4-mapped IPv6 client addresses to IPv4 (RFC 7208 section 5). */
function clientIp(ip: string): IpInfo | undefined {
  const info = parseIp(ip)
  if (info?.version === 6) {
    const groups = parseIPv6(info.ip)
    if (groups && groups.slice(0, 5).every(group => group === 0) && groups[5] === 0xffff) {
      return parseIp([groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join('.'))
    }
  }
  return info
}

/**
 * RFC 7208 check_host(<ip>, <domain>, <sender>). Never throws for DNS problems:
 * those produce temperror; syntax and limit violations produce permerror.
 */
export async function checkHost(input: SpfCheckInput, query: DnsQueryFn, limits: SpfLimits = DEFAULT_SPF_LIMITS): Promise<SpfEvaluation> {
  const domain = input.domain.trim().toLowerCase().replace(/\.$/, '')
  const ip = clientIp(input.ip)
  if (!ip) {
    return { result: 'none', explanation: `"${input.ip}" is not a valid IP address, so SPF cannot be evaluated.`, domain, trace: [], dnsLookups: 0, voidLookups: 0 }
  }
  const at = input.sender.lastIndexOf('@')
  const sender = at === -1 ? `postmaster@${input.sender}` : at === 0 ? `postmaster${input.sender}` : input.sender
  const ctx: Context = { ip, sender, helo: input.helo, protectMailbox: input.protectMailbox, query, limits, lookups: 0, voids: 0, trace: [] }
  const inner = await checkHostInner(ctx, domain, 0)
  return { ...inner, domain, trace: ctx.trace, dnsLookups: ctx.lookups, voidLookups: ctx.voids }
}

export const SPF_RESULT_MEANINGS: Record<SpfResult, string> = {
  pass: 'The client IP is authorised to send mail for the domain.',
  fail: 'The domain explicitly states that the client IP is not authorised.',
  softfail: 'The domain states that the client IP is probably not authorised (weak statement).',
  neutral: 'The domain makes no assertion about the client IP.',
  none: 'No SPF record was found, or no checkable domain was available.',
  temperror: 'A transient DNS error prevented evaluation; retrying later may succeed.',
  permerror: 'The domain\'s SPF records could not be interpreted correctly (syntax or processing-limit error).',
  unknown: 'SPF verification was inconclusive.',
}
