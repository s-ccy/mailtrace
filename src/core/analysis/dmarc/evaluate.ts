import type { DnsQueryFn } from '../../dns/cache'
import type { AlignmentCheck, AlignmentMode, DmarcPolicy } from '../types'
import { isAligned, normaliseDomain } from './alignment'
import { testingDowngrade } from './policy'
import { discoverDmarcPolicy, organizationalDomainByTreeWalk, type PolicyDiscovery } from './treewalk'

export type DmarcResult = 'pass' | 'fail' | 'none' | 'temperror' | 'permerror'

export interface DmarcIdentifier {
  identifier: 'spf' | 'dkim'
  /** SPF: MAIL FROM domain. DKIM: d= of the signature. */
  domain?: string
  /** True only for an independently verified pass. */
  authenticated: boolean
  /** True when the underlying check ended in a DNS temperror. */
  inconclusive?: boolean
  /** Short description for evidence, e.g. "DKIM d=example.com s=s1 → pass". */
  label: string
}

export interface DmarcEvaluationInput {
  /** All distinct domains found in From (RFC 9989 requires exactly one). */
  authorDomains: string[]
  identifiers: DmarcIdentifier[]
}

export interface DmarcEvaluation {
  result: DmarcResult
  explanation: string
  authorDomain?: string
  discovery?: PolicyDiscovery
  policy?: DmarcPolicy
  /** Which tag supplied the Domain Owner Assessment Policy. */
  policyTag?: 'p' | 'sp' | 'np'
  requestedPolicy?: string
  /** Policy after the t=y downgrade; only set when DMARC failed. */
  appliedPolicy?: string
  testing: boolean
  authorExists?: boolean
  checks: AlignmentCheck[]
  /** Organizational Domains determined by DNS Tree Walk. */
  organizationalDomains: Record<string, string>
  evidence: string[]
  limitations: string[]
}

function modeFor(identifier: 'spf' | 'dkim', policy: DmarcPolicy): AlignmentMode {
  return identifier === 'spf' ? policy.aspf : policy.adkim
}

/**
 * RFC 9989 DMARC evaluation from independently obtained SPF and DKIM results:
 * policy discovery, identifier alignment (strict/relaxed with DNS Tree Walk
 * Organizational Domains), pass/fail and the applicable policy tag.
 */
export async function evaluateDmarc(input: DmarcEvaluationInput, query: DnsQueryFn): Promise<DmarcEvaluation> {
  const evidence: string[] = []
  const limitations: string[] = []
  const base = { testing: false, checks: [] as AlignmentCheck[], organizationalDomains: {} as Record<string, string>, evidence, limitations }
  const authors = [...new Set(input.authorDomains.map(domain => normaliseDomain(domain)).filter((d): d is string => Boolean(d)))]
  if (authors.length === 0) return { ...base, result: 'none', explanation: 'No Author Domain could be extracted from the From header, so DMARC cannot be evaluated.' }
  if (authors.length > 1) return { ...base, result: 'none', explanation: `The From header contains ${authors.length} different domains (${authors.join(', ')}); RFC 9989 does not define DMARC validation for this case.` }
  const authorDomain = authors[0]

  const discovery = await discoverDmarcPolicy(authorDomain, query)
  for (const step of discovery.walk.steps) {
    evidence.push(`${step.queryName} TXT → ${step.status}${step.policy ? `: ${step.policy.record}` : ''}${step.note ? ` (${step.note})` : ''}`)
  }
  const organizationalDomains: Record<string, string> = { [authorDomain]: discovery.organizationalDomain }
  const common = { ...base, authorDomain, discovery, organizationalDomains }
  if (discovery.error) return { ...common, result: 'temperror', explanation: `DMARC policy discovery failed: ${discovery.error}` }
  const policy = discovery.policy
  if (!policy) return { ...common, result: 'none', explanation: discovery.explanation }
  if (!policy.policy) {
    return { ...common, policy, result: 'none', explanation: `The DMARC record at _dmarc.${policy.recordDomain} has no usable policy: ${policy.problems.join(' ')}` }
  }
  evidence.push(`Policy record (${discovery.source}): ${policy.record}`)

  let alignmentError: string | undefined
  const orgDomainOf = async (domain: string): Promise<string | undefined> => {
    if (organizationalDomains[domain]) return organizationalDomains[domain]
    const { domain: org, walk } = await organizationalDomainByTreeWalk(domain, query)
    if (org) organizationalDomains[domain] = org
    else alignmentError = walk.error
    return org
  }

  const checks: AlignmentCheck[] = []
  for (const identifier of input.identifiers) {
    const domain = normaliseDomain(identifier.domain)
    const check: AlignmentCheck = { identifier: identifier.identifier, domain, basis: 'independently-verified', authenticated: identifier.authenticated, relaxed: null, strict: null }
    checks.push(check)
    if (!domain) continue
    check.strict = domain === authorDomain
    if (!identifier.authenticated) continue
    if (check.strict) {
      check.relaxed = true
      continue
    }
    if (modeFor(identifier.identifier, policy) === 'strict') {
      // Strict mode needs only a string comparison (RFC 9989 section 4.10.2).
      check.relaxed = null
      continue
    }
    const org = await orgDomainOf(domain)
    check.relaxed = org === undefined ? null : isAligned(authorDomain, domain, 'relaxed', d => organizationalDomains[d])
  }

  const aligned = checks.filter(check => check.authenticated && (modeFor(check.identifier, policy) === 'strict' ? check.strict : check.relaxed))
  for (const check of checks) {
    const mode = modeFor(check.identifier, policy)
    const label = input.identifiers[checks.indexOf(check)].label
    const status = !check.authenticated ? 'not authenticated' : aligned.includes(check) ? `aligned (${mode})` : `not aligned (${mode})`
    evidence.push(`${label}: ${status}`)
  }

  let policyTag: 'p' | 'sp' | 'np' = 'p'
  let authorExists: boolean | undefined
  if (discovery.source !== 'author') {
    policyTag = policy.subdomainPolicy ? 'sp' : 'p'
    if (policy.nonExistentPolicy) {
      const existence = await query(authorDomain, 'A')
      if (existence.status === 'NXDOMAIN') {
        authorExists = false
        policyTag = 'np'
      } else if (existence.status === 'NOERROR') {
        authorExists = true
      } else {
        limitations.push(`Could not determine whether ${authorDomain} exists (${existence.status}); the existing-subdomain policy is assumed.`)
      }
      evidence.push(`${authorDomain} A → ${existence.status}`)
    }
  }
  const requestedPolicy = policyTag === 'np' ? policy.nonExistentPolicy : policyTag === 'sp' ? policy.subdomainPolicy : policy.policy
  const result = { ...common, policy, policyTag, requestedPolicy, testing: policy.testing, authorExists, checks }
  const policyText = `${policyTag}=${requestedPolicy}${policy.testing ? ' with t=y (testing)' : ''}`

  if (aligned.length > 0) {
    const via = aligned.map(check => `${check.identifier.toUpperCase()} (${check.domain})`).join(' and ')
    return { ...result, result: 'pass', explanation: `DMARC passes: ${via} ${aligned.length > 1 ? 'are' : 'is'} authenticated and aligned with the Author Domain ${authorDomain}. The published policy (${policyText}) is not applied to passing mail.` }
  }
  const inconclusive = input.identifiers.filter(identifier => identifier.inconclusive)
  if (inconclusive.length > 0) {
    return { ...result, result: 'temperror', explanation: `No aligned pass was found, but ${inconclusive.map(identifier => identifier.label).join('; ')} ended in a temporary DNS error, so DMARC can neither pass nor fail (RFC 9989 section 5.3.6).` }
  }
  if (alignmentError) {
    return { ...result, result: 'temperror', explanation: `Alignment could not be completed because a DNS Tree Walk failed (${alignmentError}).` }
  }
  const appliedPolicy = policy.testing ? testingDowngrade(requestedPolicy ?? 'none') : requestedPolicy
  const anyAuthenticated = checks.some(check => check.authenticated)
  const reason = anyAuthenticated
    ? 'authenticated identifiers exist but none is aligned with the Author Domain'
    : 'no SPF or DKIM pass was independently obtained'
  const testingNote = policy.testing && appliedPolicy !== requestedPolicy
    ? ` Because t=y is set, the Domain Owner asks receivers to apply ${appliedPolicy} instead of ${requestedPolicy}.`
    : ''
  return {
    ...result,
    appliedPolicy,
    result: 'fail',
    explanation: `DMARC fails for ${authorDomain}: ${reason}. The Domain Owner Assessment Policy is ${policyText}.${testingNote} Receivers decide the final handling.`,
  }
}
