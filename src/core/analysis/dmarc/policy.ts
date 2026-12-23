import type { AlignmentMode, DmarcPolicy } from '../types'
import { parseTagList } from '../dkim/signature'

const POLICIES = new Set(['none', 'quarantine', 'reject'])

/** True when the TXT string is a DMARC Policy Record candidate (v=DMARC1 as the first tag). */
export function isDmarcRecord(text: string): boolean {
  return /^\s*v\s*=\s*DMARC1\s*(?:;|$)/.test(text)
}

function alignment(value: string | undefined, tag: string, problems: string[]): AlignmentMode {
  if (value === undefined) return 'relaxed'
  const lower = value.toLowerCase()
  if (lower === 's') return 'strict'
  if (lower !== 'r') problems.push(`Invalid ${tag}= value "${value}"; the default (relaxed) applies.`)
  return 'relaxed'
}

function hasReportingUri(value: string | undefined): boolean {
  return (value ?? '').split(',').some(uri => /^[a-z][a-z0-9+.-]*:\S+/i.test(uri.trim()))
}

/**
 * Parses a DMARC Policy Record per RFC 9989 section 4.7. Returns undefined when
 * the text is not a DMARC record (records not starting with v=DMARC1 are ignored).
 */
export function parseDmarcRecord(record: string, recordDomain: string): DmarcPolicy | undefined {
  if (!isDmarcRecord(record)) return undefined
  const { tags: rawTags, problems } = parseTagList(record)
  const tags: Record<string, string> = {}
  for (const [name, value] of Object.entries(rawTags)) tags[name.toLowerCase()] = value

  const policyTag = (name: 'p' | 'sp' | 'np') => {
    const value = tags[name]?.toLowerCase()
    if (value === undefined) return { value: undefined, valid: true }
    if (POLICIES.has(value)) return { value, valid: true }
    problems.push(`Invalid ${name}= value "${tags[name]}".`)
    return { value: undefined, valid: false }
  }
  const p = policyTag('p')
  const sp = policyTag('sp')
  const np = policyTag('np')

  let policy = p.value
  let subdomainPolicy = sp.value
  let nonExistentPolicy = np.value
  if (!p.value || !sp.valid || !np.valid) {
    // RFC 9989 section 4.10.1: a missing/invalid p (or invalid sp/np) means p=none
    // when a valid rua is present; otherwise no DMARC processing applies.
    if (hasReportingUri(tags.rua)) {
      problems.push(`${p.value ? 'The sp=/np= tag is invalid' : 'No valid p= tag'}; because rua= is present the record is treated as p=none.`)
      policy = 'none'
      subdomainPolicy = undefined
      nonExistentPolicy = undefined
    } else {
      problems.push(`${p.value ? 'The sp=/np= tag is invalid' : 'No valid p= tag'} and no reporting address; RFC 9989 says no DMARC processing applies.`)
      policy = undefined
      subdomainPolicy = undefined
      nonExistentPolicy = undefined
    }
  }

  const testingValue = tags.t?.toLowerCase()
  if (testingValue !== undefined && testingValue !== 'y' && testingValue !== 'n') problems.push(`Invalid t= value "${tags.t}"; the default (n) applies.`)
  const psdValue = tags.psd?.toLowerCase()
  if (psdValue !== undefined && !['y', 'n', 'u'].includes(psdValue)) problems.push(`Invalid psd= value "${tags.psd}"; the default (u) applies.`)
  if (tags.pct !== undefined) problems.push(`pct=${tags.pct} is obsolete: RFC 9989 removed the pct tag, so it is ignored (t=y is the replacement for gradual roll-out).`)
  if (tags.ri !== undefined) problems.push('ri= is obsolete in RFC 9989 and is ignored.')
  if (tags.rf !== undefined) problems.push('rf= is obsolete in RFC 9989 and is ignored.')

  return {
    recordDomain,
    record,
    tags,
    policy,
    subdomainPolicy,
    nonExistentPolicy,
    adkim: alignment(tags.adkim, 'adkim', problems),
    aspf: alignment(tags.aspf, 'aspf', problems),
    testing: testingValue === 'y',
    psd: psdValue && ['y', 'n', 'u'].includes(psdValue) ? psdValue : undefined,
    problems,
  }
}

/** One level below the requested policy, as RFC 9989 describes for t=y. */
export function testingDowngrade(policy: string): string {
  if (policy === 'reject') return 'quarantine'
  if (policy === 'quarantine') return 'none'
  return policy
}
