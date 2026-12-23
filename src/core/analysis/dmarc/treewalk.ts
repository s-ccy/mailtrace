import type { DnsQueryFn } from '../../dns/cache'
import type { DnsStatus } from '../../dns/types'
import type { DmarcPolicy } from '../types'
import { isDmarcRecord, parseDmarcRecord } from './policy'
import { normaliseDomain } from './alignment'

export interface TreeWalkStep {
  domain: string
  queryName: string
  status: DnsStatus
  /** TXT strings that look like DMARC records. */
  candidates: string[]
  /** Set when exactly one valid DMARC record was found. */
  policy?: DmarcPolicy
  note?: string
}

export interface TreeWalkResult {
  startDomain: string
  steps: TreeWalkStep[]
  /** Domains with a single valid record, longest to shortest. */
  found: { domain: string; policy: DmarcPolicy }[]
  /** Set when a DNS error prevented a complete walk. */
  error?: string
}

/**
 * Domains queried by the RFC 9989 section 4.10 DNS Tree Walk: the start domain,
 * then (if it has 8+ labels) a jump to its 7 right-most labels, then one label
 * at a time down to the top-level domain. At most 8 queries.
 */
export function treeWalkTargets(domain: string): string[] {
  const labels = domain.split('.').filter(Boolean)
  const targets = [labels.join('.')]
  let count = labels.length >= 8 ? 7 : labels.length - 1
  while (count >= 1) {
    targets.push(labels.slice(-count).join('.'))
    count--
  }
  return targets
}

/** Performs the DNS Tree Walk, stopping early at a record that carries psd=y or psd=n. */
export async function dmarcTreeWalk(startDomain: string, query: DnsQueryFn): Promise<TreeWalkResult> {
  const start = normaliseDomain(startDomain) ?? startDomain
  const result: TreeWalkResult = { startDomain: start, steps: [], found: [] }
  for (const domain of treeWalkTargets(start)) {
    const queryName = `_dmarc.${domain}`
    const response = await query(queryName, 'TXT')
    const step: TreeWalkStep = { domain, queryName, status: response.status, candidates: [] }
    result.steps.push(step)
    if (response.status === 'SERVFAIL' || response.status === 'ERROR' || response.status === 'REFUSED') {
      step.note = response.error ?? `Lookup failed (${response.status}).`
      result.error = `DMARC lookup for ${queryName} failed (${response.error ?? response.status}).`
      return result
    }
    step.candidates = response.answers.map(answer => answer.data).filter(isDmarcRecord)
    if (step.candidates.length > 1) {
      step.note = `${step.candidates.length} DMARC records were published; RFC 9989 requires all of them to be discarded.`
      continue
    }
    if (step.candidates.length === 0) continue
    const policy = parseDmarcRecord(step.candidates[0], domain)
    if (!policy) continue
    step.policy = policy
    result.found.push({ domain, policy })
    if (policy.psd === 'y' || policy.psd === 'n') {
      step.note = `psd=${policy.psd} ends the walk.`
      break
    }
  }
  return result
}

/** Organizational Domain selection from a completed walk (RFC 9989 section 4.10.2). */
export function selectOrganizationalDomain(walk: TreeWalkResult): string {
  const startLabels = walk.startDomain.split('.')
  for (const { domain, policy } of walk.found) {
    if (policy.psd === 'n') return domain
    if (policy.psd === 'y' && domain !== walk.startDomain) {
      return startLabels.slice(-(domain.split('.').length + 1)).join('.')
    }
  }
  const candidates = walk.found.filter(({ domain, policy }) => !(policy.psd === 'y' && domain === walk.startDomain))
  return candidates.length > 0 ? candidates[candidates.length - 1].domain : walk.startDomain
}

export type PolicySource = 'author' | 'organizational' | 'psd' | 'none'

export interface PolicyDiscovery {
  authorDomain: string
  organizationalDomain: string
  policy?: DmarcPolicy
  source: PolicySource
  walk: TreeWalkResult
  error?: string
  explanation: string
}

/** DMARC Policy Discovery (RFC 9989 section 4.10.1): Author Domain, then Organizational Domain, then PSD. */
export async function discoverDmarcPolicy(authorDomain: string, query: DnsQueryFn): Promise<PolicyDiscovery> {
  const walk = await dmarcTreeWalk(authorDomain, query)
  const author = walk.startDomain
  const organizationalDomain = selectOrganizationalDomain(walk)
  const base = { authorDomain: author, organizationalDomain, walk }
  const authorRecord = walk.found.find(entry => entry.domain === author)
  if (authorRecord) {
    return { ...base, policy: authorRecord.policy, source: 'author', explanation: `A DMARC record is published for the Author Domain itself (_dmarc.${author}).` }
  }
  if (walk.error) {
    return { ...base, source: 'none', error: walk.error, explanation: `Policy discovery could not complete: ${walk.error}` }
  }
  const orgRecord = walk.found.find(entry => entry.domain === organizationalDomain)
  if (orgRecord) {
    return { ...base, policy: orgRecord.policy, source: 'organizational', explanation: `No record exists for ${author}; the record of its Organizational Domain ${organizationalDomain} applies.` }
  }
  const psdRecord = walk.found.find(entry => entry.policy.psd === 'y')
  if (psdRecord) {
    return { ...base, policy: psdRecord.policy, source: 'psd', explanation: `Neither ${author} nor ${organizationalDomain} publishes a record; the Public Suffix Domain record at ${psdRecord.domain} applies.` }
  }
  return { ...base, source: 'none', explanation: `No DMARC record was found for ${author} or any parent domain, so DMARC does not apply.` }
}

/** Organizational Domain for alignment, via a DNS Tree Walk. Returns undefined on DNS error. */
export async function organizationalDomainByTreeWalk(domain: string, query: DnsQueryFn): Promise<{ domain?: string; walk: TreeWalkResult }> {
  const walk = await dmarcTreeWalk(domain, query)
  if (walk.error) return { walk }
  return { domain: selectOrganizationalDomain(walk), walk }
}
