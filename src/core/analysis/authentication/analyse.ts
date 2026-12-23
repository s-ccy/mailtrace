import type { EmailMessage } from '../../email/models/email'
import { parseDkimSignature } from '../dkim/signature'
import { domainOfIdentity, isAligned, normaliseDomain, organizationalDomainFromPsl } from '../dmarc/alignment'
import type { OrgDomainResolver } from '../dmarc/alignment'
import type {
  AlignmentCheck, AlignmentMode, AnalysisOptions, AuthProtocol, AuthResultEntry, AuthenticationAnalysis, DkimSignatureInfo,
  DmarcAlignment, DmarcPolicy, IndependentVerification,
} from '../types'
import { collectReportedResults } from './reported'

export const DMARC_RFC9989_NOTES = [
  'DMARC is evaluated according to RFC 9989, which replaces RFC 7489: the Organizational Domain is found with a DNS tree walk instead of the Public Suffix List, the pct= tag no longer exists, and a t= flag signals that the domain owner is testing its policy.',
  'DMARC passes when at least one authenticated identifier (an SPF pass or a DKIM pass) is aligned with the From domain. An SPF or DKIM pass alone is not a DMARC pass.',
]

const PSL_LIMITATION =
  'Organizational Domains were approximated offline with the Public Suffix List (PSL). RFC 9989 uses a DNS tree walk, which can give a different answer for some domains; this alignment is therefore inferred.'

/** Single author domain from the From field; undefined (with a reason) when there is not exactly one. */
export function authorDomainOf(message: Pick<EmailMessage, 'from'>): { domain?: string; problem?: string } {
  const withDomain = message.from.filter(address => address.domain)
  if (message.from.length === 0) return { problem: 'There is no From address, so there is no author domain for DMARC.' }
  if (message.from.length > 1) return { problem: 'The From field contains more than one address; DMARC cannot select a single author domain (receivers commonly reject or treat such messages specially).' }
  if (!withDomain.length) return { problem: 'The From address has no valid domain.' }
  return { domain: normaliseDomain(withDomain[0].domain) }
}

export interface AlignmentInput {
  authorDomain?: string
  authorProblem?: string
  /** The SPF result relied upon (verified or primary reported). */
  spf?: AuthResultEntry
  /** Domain to show for SPF when there is no SPF result (e.g. the Return-Path domain). */
  fallbackSpfDomain?: string
  /** DKIM results relied upon (verified or primary reported). */
  dkim: AuthResultEntry[]
  signatures: DkimSignatureInfo[]
  policy?: DmarcPolicy
  treeWalkOrganizationalDomain?: string
}

const DEFINITIVE_FAIL = new Set(['fail', 'softfail', 'neutral', 'none', 'permerror', 'temperror', 'policy'])

function authenticatedState(result: string | undefined): boolean | null {
  if (!result) return null
  if (result === 'pass') return true
  return DEFINITIVE_FAIL.has(result) ? false : null
}

/**
 * Offline (or post-verification) DMARC identifier alignment.
 * - Each SPF/DKIM result becomes an AlignmentCheck with relaxed and strict alignment.
 * - `anyAligned` is true when any authenticated identifier aligns in the applicable mode
 *   (policy adkim/aspf when known, otherwise relaxed); false when every identifier has a
 *   known outcome and none is an aligned pass; null when undeterminable.
 */
export function computeAlignment(input: AlignmentInput): DmarcAlignment {
  const tree = normaliseDomain(input.treeWalkOrganizationalDomain)
  const resolver: OrgDomainResolver = domain => (tree && (domain === tree || domain.endsWith(`.${tree}`)) ? tree : organizationalDomainFromPsl(domain))
  const method: DmarcAlignment['organizationalDomainMethod'] = !input.authorDomain ? 'unavailable' : tree ? 'dns-tree-walk' : 'psl-approximation'
  const author = input.authorDomain
  const aspf: AlignmentMode = input.policy?.aspf ?? 'relaxed'
  const adkim: AlignmentMode = input.policy?.adkim ?? 'relaxed'
  const align = (domain: string | undefined, mode: AlignmentMode) => (author && domain ? isAligned(author, domain, mode, resolver) : null)

  const checks: AlignmentCheck[] = []
  const spfDomain = input.spf?.evaluatedDomain ?? normaliseDomain(input.fallbackSpfDomain)
  if (input.spf || spfDomain) {
    checks.push({
      identifier: 'spf',
      domain: spfDomain,
      basis: input.spf?.sourceType ?? 'unavailable',
      authenticated: authenticatedState(input.spf?.result),
      relaxed: align(spfDomain, 'relaxed'),
      strict: align(spfDomain, 'strict'),
    })
  }
  const dkimDomains = new Set<string>()
  for (const entry of input.dkim) {
    if (entry.evaluatedDomain) dkimDomains.add(entry.evaluatedDomain)
    checks.push({
      identifier: 'dkim',
      domain: entry.evaluatedDomain,
      basis: entry.sourceType,
      authenticated: authenticatedState(entry.result),
      relaxed: align(entry.evaluatedDomain, 'relaxed'),
      strict: align(entry.evaluatedDomain, 'strict'),
    })
  }
  for (const signature of input.signatures) {
    if (!signature.domain || dkimDomains.has(signature.domain)) continue
    dkimDomains.add(signature.domain)
    checks.push({ identifier: 'dkim', domain: signature.domain, basis: 'unavailable', authenticated: null, relaxed: align(signature.domain, 'relaxed'), strict: align(signature.domain, 'strict') })
  }

  const modeFor = (check: AlignmentCheck) => (check.identifier === 'spf' ? aspf : adkim)
  const alignedIn = (check: AlignmentCheck) => (modeFor(check) === 'strict' ? check.strict : check.relaxed)
  let anyAligned: boolean | null
  if (!author) anyAligned = null
  else if (checks.some(check => check.authenticated === true && alignedIn(check) === true)) anyAligned = true
  else if (checks.length > 0 && checks.every(check => check.authenticated !== null)) anyAligned = false
  else anyAligned = null

  const limitations: string[] = []
  if (method === 'psl-approximation') limitations.push(PSL_LIMITATION)
  if (method === 'dns-tree-walk') limitations.push('The author Organizational Domain was determined with a DNS tree walk; other domains outside that tree still use the Public Suffix List approximation.')
  if (!input.policy) limitations.push('The DMARC policy record (p=, sp=, np=, adkim=, aspf=, t=) is not known offline, so relaxed alignment (the default) was assumed.')
  if (checks.some(check => check.basis === 'reported')) limitations.push('The SPF/DKIM pass or fail values used here are reported by a mail server, not independently verified.')
  if (input.authorProblem) limitations.push(input.authorProblem)

  const authorOrg = author ? resolver(author) : undefined
  let explanation: string
  if (!author) explanation = `Alignment cannot be calculated: ${input.authorProblem ?? 'no author domain.'}`
  else if (!checks.length) explanation = `No SPF or DKIM identifiers are available to compare with the author domain ${author}.`
  else if (anyAligned === true) {
    const which = checks.filter(check => check.authenticated === true && alignedIn(check)).map(check => `${check.identifier.toUpperCase()} (${check.domain})`).join(', ')
    explanation = `At least one authenticated identifier aligns with the From domain ${author}: ${which}. Based on this evidence DMARC would be expected to pass, but the policy and results were not independently verified.`
  } else if (anyAligned === false) {
    explanation = `No authenticated identifier aligns with the From domain ${author}${authorOrg ? ` (Organizational Domain ${authorOrg})` : ''}. If the domain publishes a DMARC policy, the message would be expected to fail DMARC.`
  } else {
    explanation = `Alignment is undeterminable: some identifiers have no pass/fail result available (for example a DKIM signature that has not been verified).`
  }
  return { authorDomain: author, authorOrganizationalDomain: authorOrg, organizationalDomainMethod: method, checks, anyAligned, explanation, limitations }
}

function unavailableEntry(protocol: AuthProtocol, reason: string, domain?: string, identity?: string): AuthResultEntry {
  return {
    id: `unavailable-${protocol}${domain ? `-${domain}` : ''}`,
    protocol,
    sourceType: 'unavailable',
    reporterTrust: 'unknown',
    evaluatedDomain: domain,
    evaluatedIdentity: identity,
    result: 'unavailable',
    confidence: 'low',
    limitations: [reason],
    evidence: [],
    online: false,
    properties: {},
    explanation: reason,
    recommendedSteps: ['Enable online verification (opt-in) or obtain the complete original message with transport headers.'],
  }
}

/** Results relied upon for a protocol: verified results when available, otherwise the primary reported ones. */
export function reliedResults(auth: Pick<AuthenticationAnalysis, 'spf' | 'dkim' | 'dmarc' | 'primary' | 'verification'>, protocol: 'spf' | 'dkim' | 'dmarc'): AuthResultEntry[] {
  const verification = auth.verification
  if (verification) {
    const verified = protocol === 'dkim' ? verification.dkim : verification[protocol] ? [verification[protocol]!] : []
    if (verified.length) return verified
  }
  const ids = new Set(auth.primary?.entryIds ?? [])
  return auth[protocol].filter(entry => entry.sourceType === 'reported' && ids.has(entry.id))
}

export function analyseAuthentication(
  message: Pick<EmailMessage, 'headers' | 'from' | 'returnPath'>, options: Pick<AnalysisOptions, 'trustBoundary' | 'now'>,
): AuthenticationAnalysis {
  const reported = collectReportedResults(message, options.trustBoundary)
  const nowSeconds = Math.floor(Date.parse(options.now ?? new Date().toISOString()) / 1000)
  const dkimSignatures = message.headers.filter(header => header.key === 'dkim-signature').map(header => parseDkimSignature(header, Number.isFinite(nowSeconds) ? nowSeconds : undefined))
  const primary = { entryIds: reported.primaryEntryIds, authservId: reported.primaryAuthservId, headerIndex: reported.primaryHeaderIndex, explanation: reported.primaryExplanation || 'No reported authentication results are available.' }

  const notes: string[] = []
  const hasReported = reported.spf.length + reported.dkim.length + reported.dmarc.length > 0
  if (hasReported) notes.push('Authentication-Results and Received-SPF headers are claims written by mail servers. MailTrace shows them as "reported" and has not re-verified them; their presence or valid syntax is not proof that they are genuine.')
  else notes.push('No Authentication-Results or Received-SPF headers were found, so there are no reported SPF, DKIM or DMARC results.')
  notes.push(...reported.notes, ...reported.problems)
  if (reported.otherMethods.length) notes.push(`Other reported methods (informational): ${reported.otherMethods.map(m => `${m.method}=${m.result}`).join(', ')}.`)
  notes.push(...DMARC_RFC9989_NOTES)

  const spf = [...reported.spf]
  const dkim = [...reported.dkim]
  const dmarc = [...reported.dmarc]
  if (!spf.length) {
    const rp = message.returnPath?.address
    spf.push(unavailableEntry('spf', 'No SPF result is available. SPF needs the connecting IP address and envelope sender recorded by the receiving server, plus DNS lookups; offline analysis cannot evaluate it.', domainOfIdentity(rp), rp || undefined))
  }
  if (!dkim.length) {
    if (dkimSignatures.length) {
      for (const signature of dkimSignatures) {
        dkim.push(unavailableEntry('dkim', `A DKIM signature from ${signature.domain ?? 'an unnamed domain'} (selector ${signature.selector ?? '?'}) is present, but no verification result is available. A signature header alone proves nothing until it is cryptographically verified.`, signature.domain, signature.identity))
      }
    } else {
      dkim.push(unavailableEntry('dkim', 'There is no DKIM signature and no reported DKIM result.'))
    }
  }
  const author = authorDomainOf(message)
  if (!dmarc.length) dmarc.push(unavailableEntry('dmarc', 'No DMARC result is available. DMARC requires the domain\'s policy record from DNS; offline, only identifier alignment can be estimated.', author.domain))

  const partial = { spf, dkim, dmarc, primary }
  const alignment = computeAlignment({
    authorDomain: author.domain,
    authorProblem: author.problem,
    spf: reliedResults(partial, 'spf')[0],
    fallbackSpfDomain: domainOfIdentity(message.returnPath?.address),
    dkim: reliedResults(partial, 'dkim'),
    signatures: dkimSignatures,
  })
  return { spf, dkim, dmarc, arc: reported.arc, dkimSignatures, alignment, notes, primary }
}

/** Recomputes alignment after independent verification (verified results and tree-walk org domain). */
export function alignmentWithVerification(auth: AuthenticationAnalysis, verification: IndependentVerification, authorDomain: string | undefined, fallbackSpfDomain: string | undefined): DmarcAlignment {
  const withVerification = { ...auth, verification }
  return computeAlignment({
    authorDomain,
    authorProblem: authorDomain ? undefined : auth.alignment.limitations.find(text => /From/.test(text)),
    spf: reliedResults(withVerification, 'spf')[0],
    fallbackSpfDomain,
    dkim: reliedResults(withVerification, 'dkim'),
    signatures: auth.dkimSignatures,
    policy: verification.policy,
    treeWalkOrganizationalDomain: verification.organizationalDomain?.domain,
  })
}
