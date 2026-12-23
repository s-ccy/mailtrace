import type { EmailMessage } from '../../email/models/email'
import { getHeaders } from '../../email/models/email'
import type { DnsResolver } from '../../dns/types'
import type { AnalysisResult, AuthProtocol, AuthResultEntry, AuthSourceType, Confidence, IndependentVerification } from '../types'
import { createRunResolver } from '../../dns/cache'
import { checkHost, SPF_RESULT_MEANINGS, type SpfEvaluation } from '../spf/evaluate'
import { deriveSpfInputs, type SpfInputs } from '../spf/inputs'
import { verifyDkimSignature, type DkimVerification } from '../dkim/verify'
import { evaluateDmarc, type DmarcEvaluation, type DmarcIdentifier } from '../dmarc/evaluate'
import { domainOfIdentity } from '../dmarc/alignment'

export const MAX_VERIFIED_SIGNATURES = 5

export interface VerifyOptions {
  resolver: DnsResolver
  signal?: AbortSignal
  resolverLabel?: string
  /** Whether lookups left the device. Defaults to true unless the resolver id is "mock". */
  online?: boolean
  /** Analysis time in seconds (tests). */
  nowSeconds?: number
}

interface EntryInput {
  id: string
  protocol: AuthProtocol
  sourceType: AuthSourceType
  result: string
  explanation: string
  confidence: Confidence
  evaluatedDomain?: string
  evaluatedIdentity?: string
  properties: Record<string, string | undefined>
  evidence: string[]
  limitations: string[]
  recommendedSteps: string[]
  reason?: string
}

function compactProperties(properties: Record<string, string | undefined>): Record<string, string> {
  const output: Record<string, string> = {}
  for (const [key, value] of Object.entries(properties)) if (value) output[key] = value
  return output
}

/**
 * Runs SPF, DKIM and DMARC checks using DNS answers from the supplied resolver.
 * Only DNS names and record types are sent to the resolver. SPF evaluation
 * stops before expanding macros that would disclose the sender mailbox. Never throws for
 * DNS or crypto failures; they are recorded in the result.
 */
export async function verifyIndependently(
  message: EmailMessage,
  result: Pick<AnalysisResult, 'routing' | 'authentication'>,
  opts: VerifyOptions,
): Promise<IndependentVerification> {
  const performedAt = new Date().toISOString()
  const resolverLabel = opts.resolverLabel ?? opts.resolver.label
  const online = opts.online ?? opts.resolver.id !== 'mock'
  const run = createRunResolver(opts.resolver, opts.signal)
  const errors: string[] = []
  const commonLimitations = [
    'DNS records were looked up at verification time, not when the message was delivered; records, keys and policies may have changed since.',
    `DNS answers come from ${resolverLabel}; MailTrace does not validate DNSSEC itself and relies on that resolver's answers.`,
  ]

  const entry = (input: EntryInput): AuthResultEntry => ({
    id: input.id,
    protocol: input.protocol,
    sourceType: input.sourceType,
    reporterTrust: 'trusted',
    evaluatedDomain: input.evaluatedDomain,
    evaluatedIdentity: input.evaluatedIdentity,
    result: input.result,
    confidence: input.confidence,
    limitations: [...input.limitations, ...commonLimitations],
    evidence: input.evidence,
    online,
    resolver: resolverLabel,
    verifiedAt: performedAt,
    properties: compactProperties(input.properties),
    reason: input.reason,
    explanation: input.explanation,
    recommendedSteps: input.recommendedSteps,
  })

  // SPF -----------------------------------------------------------------------
  let spfInputs: SpfInputs | undefined
  let spfEvaluation: SpfEvaluation | undefined
  let spf: AuthResultEntry | undefined
  try {
    spfInputs = deriveSpfInputs(message, result)
    const spfDomain = domainOfIdentity(spfInputs.mailFrom)
    if (spfInputs.ip && spfInputs.mailFrom && spfDomain) {
      spfEvaluation = await checkHost({
        ip: spfInputs.ip, domain: spfDomain, sender: spfInputs.mailFrom, helo: spfInputs.helo, protectMailbox: true,
      }, run.query)
      if (spfEvaluation.result === 'temperror') errors.push(`SPF: ${spfEvaluation.explanation}`)
      spf = entry({
        id: 'verified-spf',
        protocol: 'spf',
        sourceType: spfEvaluation.result === 'unknown' ? 'unavailable' : 'independently-verified',
        result: spfEvaluation.result,
        explanation: `${SPF_RESULT_MEANINGS[spfEvaluation.result]} ${spfEvaluation.explanation}`,
        confidence: spfEvaluation.result === 'temperror' || spfEvaluation.result === 'unknown' ? 'low' : spfInputs.confidence,
        evaluatedDomain: spfDomain,
        evaluatedIdentity: spfInputs.mailFrom,
        properties: { 'smtp.mailfrom': spfInputs.mailFrom, 'smtp.helo': spfInputs.helo, 'client-ip': spfInputs.ip },
        evidence: [
          ...(spfEvaluation.record ? [`SPF record for ${spfDomain}: ${spfEvaluation.record}`] : []),
          ...spfEvaluation.trace.map(step => `${'  '.repeat(step.depth)}${step.domain} ${step.term}: ${step.outcome}`),
          `DNS-querying terms used: ${spfEvaluation.dnsLookups}/10; void lookups: ${spfEvaluation.voidLookups}/2`,
        ],
        limitations: [
          'The SPF inputs (client IP, MAIL FROM, HELO) are reconstructed from headers; the receiving server may have evaluated different values.',
          ...(spfInputs.nullSender ? ['The message has a null reverse-path, so the HELO identity was checked instead of a MAIL FROM address.'] : []),
        ],
        recommendedSteps: spfSteps(spfEvaluation.result),
        reason: spfInputs.derivation,
      })
    } else {
      const missing = [!spfInputs.ip && 'client IP', !(spfInputs.mailFrom && spfDomain) && 'MAIL FROM identity'].filter(Boolean).join(' and ')
      spf = entry({
        id: 'verified-spf',
        protocol: 'spf',
        sourceType: 'unavailable',
        result: 'unknown',
        explanation: `SPF could not be evaluated independently because the ${missing} could not be determined from the message.`,
        confidence: 'low',
        evaluatedIdentity: spfInputs.mailFrom,
        properties: { 'smtp.mailfrom': spfInputs.mailFrom, 'smtp.helo': spfInputs.helo, 'client-ip': spfInputs.ip },
        evidence: [spfInputs.derivation],
        limitations: ['SPF needs the SMTP client IP and envelope sender, which a stored message only records indirectly.'],
        recommendedSteps: ['Rely on the receiving server\'s reported SPF result, and check whether that server is inside your trust boundary.'],
      })
    }
  } catch (error) {
    errors.push(`SPF verification failed unexpectedly: ${error instanceof Error ? error.message : String(error)}`)
  }

  // DKIM ----------------------------------------------------------------------
  const signatures = getHeaders(message, 'dkim-signature')
  const dkimResults: DkimVerification[] = []
  const dkim: AuthResultEntry[] = []
  if (signatures.length > MAX_VERIFIED_SIGNATURES) {
    errors.push(`Only the first ${MAX_VERIFIED_SIGNATURES} of ${signatures.length} DKIM signatures were verified (resource limit).`)
  }
  for (const [index, header] of signatures.slice(0, MAX_VERIFIED_SIGNATURES).entries()) {
    try {
      const verification = await verifyDkimSignature(message, header, run.query, { nowSeconds: opts.nowSeconds })
      dkimResults.push(verification)
      if (verification.result === 'temperror') errors.push(`DKIM (${verification.domain ?? 'unknown domain'}): ${verification.explanation}`)
      dkim.push(entry({
        id: `verified-dkim-${index + 1}`,
        protocol: 'dkim',
        sourceType: verification.unverifiable ? 'unavailable' : 'independently-verified',
        result: verification.result,
        explanation: verification.explanation,
        confidence: dkimConfidence(verification),
        evaluatedDomain: verification.domain,
        evaluatedIdentity: verification.signature.identity ?? (verification.domain ? `@${verification.domain}` : undefined),
        properties: {
          'header.d': verification.domain,
          'header.s': verification.selector,
          'header.a': verification.signature.algorithm,
          'header.i': verification.signature.identity,
          'header.b': verification.signature.signature?.slice(0, 8),
        },
        evidence: verification.evidence,
        limitations: verification.limitations,
        recommendedSteps: dkimSteps(verification),
      }))
    } catch (error) {
      errors.push(`DKIM verification failed unexpectedly: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (signatures.length === 0) {
    dkim.push(entry({
      id: 'verified-dkim-none',
      protocol: 'dkim',
      sourceType: 'independently-verified',
      result: 'none',
      explanation: 'The message carries no DKIM-Signature header, so there is nothing to verify.',
      confidence: message.capabilities.completeHeaders ? 'high' : 'medium',
      properties: {},
      evidence: ['No DKIM-Signature header fields were found.'],
      limitations: message.capabilities.completeHeaders ? [] : ['The header block may be incomplete, so a signature could have been lost.'],
      recommendedSteps: ['Unsigned mail cannot be tied to a domain cryptographically; weigh other evidence such as SPF and routing.'],
    }))
  }

  // DMARC ---------------------------------------------------------------------
  let dmarc: AuthResultEntry | undefined
  let dmarcEvaluation: DmarcEvaluation | undefined
  try {
    const spfDomain = domainOfIdentity(spfInputs?.mailFrom)
    const identifiers: DmarcIdentifier[] = []
    if (spfEvaluation) {
      identifiers.push({
        identifier: 'spf',
        domain: spfDomain,
        authenticated: spfEvaluation.result === 'pass',
        inconclusive: spfEvaluation.result === 'temperror' || spfEvaluation.result === 'unknown',
        label: `SPF ${spfDomain ?? ''} → ${spfEvaluation.result}`,
      })
    }
    for (const verification of dkimResults) {
      identifiers.push({
        identifier: 'dkim',
        domain: verification.domain,
        authenticated: verification.result === 'pass' && !verification.testing,
        inconclusive: verification.result === 'temperror',
        label: `DKIM d=${verification.domain ?? '?'} s=${verification.selector ?? '?'} → ${verification.result}${verification.testing ? ' (testing key)' : ''}`,
      })
    }
    const authorDomains = message.from.map(address => address.domain).filter(Boolean)
    dmarcEvaluation = await evaluateDmarc({ authorDomains, identifiers }, run.query)
    if (dmarcEvaluation.result === 'temperror') errors.push(`DMARC: ${dmarcEvaluation.explanation}`)
    const limitations = [...dmarcEvaluation.limitations]
    if (!spfEvaluation) limitations.push('SPF could not be evaluated independently, so DMARC relied on DKIM alone; an aligned SPF pass may have been missed.')
    else if (spfInputs && spfInputs.confidence === 'low') limitations.push('The SPF inputs were reconstructed with low confidence, so the SPF side of DMARC may differ from what the receiver computed.')
    if (dkimResults.some(verification => verification.unverifiable)) limitations.push('DKIM signatures could not be verified from this input, so DMARC relied on SPF alone.')
    if (dmarcEvaluation.policy?.problems.length) limitations.push(...dmarcEvaluation.policy.problems)
    if (dmarcEvaluation.testing) limitations.push('The policy has t=y: the Domain Owner is testing and asks receivers to apply a policy one level weaker than published.')
    dmarc = entry({
      id: 'verified-dmarc',
      protocol: 'dmarc',
      sourceType: 'independently-verified',
      result: dmarcEvaluation.result,
      explanation: dmarcEvaluation.explanation,
      confidence: dmarcConfidence(dmarcEvaluation, spfInputs, spfEvaluation, dkimResults),
      evaluatedDomain: dmarcEvaluation.authorDomain,
      evaluatedIdentity: dmarcEvaluation.authorDomain,
      properties: {
        'header.from': dmarcEvaluation.authorDomain,
        'policy.source': dmarcEvaluation.discovery?.source,
        'policy.domain': dmarcEvaluation.policy?.recordDomain,
        'policy.tag': dmarcEvaluation.policyTag,
        'policy.requested': dmarcEvaluation.requestedPolicy,
        'policy.applied': dmarcEvaluation.appliedPolicy,
        'policy.testing': dmarcEvaluation.policy ? (dmarcEvaluation.testing ? 'y' : 'n') : undefined,
        adkim: dmarcEvaluation.policy?.adkim,
        aspf: dmarcEvaluation.policy?.aspf,
      },
      evidence: dmarcEvaluation.evidence,
      limitations,
      recommendedSteps: dmarcSteps(dmarcEvaluation),
    })
  } catch (error) {
    errors.push(`DMARC evaluation failed unexpectedly: ${error instanceof Error ? error.message : String(error)}`)
  }

  const orgDomain = dmarcEvaluation?.discovery && !dmarcEvaluation.discovery.error ? dmarcEvaluation.discovery.organizationalDomain : undefined
  return {
    performedAt,
    resolver: resolverLabel,
    spf,
    dkim,
    dmarc,
    policy: dmarcEvaluation?.policy,
    organizationalDomain: orgDomain ? { domain: orgDomain, method: 'dns-tree-walk' } : undefined,
    queries: run.log,
    errors,
    spfInputs: spfInputs ? { ip: spfInputs.ip, mailFrom: spfInputs.mailFrom, helo: spfInputs.helo, derivation: spfInputs.derivation } : undefined,
  }
}

function dkimConfidence(verification: DkimVerification): Confidence {
  if (verification.unverifiable) return 'low'
  if (verification.result === 'pass' || verification.result === 'fail' || verification.result === 'policy') return 'high'
  if (verification.result === 'permerror') return 'medium'
  return 'low'
}

function dmarcConfidence(evaluation: DmarcEvaluation, spfInputs: SpfInputs | undefined, spf: SpfEvaluation | undefined, dkim: DkimVerification[]): Confidence {
  if (evaluation.result === 'temperror') return 'low'
  if (evaluation.result === 'none') return evaluation.policy ? 'medium' : 'high'
  if (evaluation.result === 'pass') {
    const viaDkim = evaluation.checks.some(check => check.identifier === 'dkim' && check.authenticated && (check.strict || check.relaxed))
    return viaDkim ? 'high' : spfInputs?.confidence ?? 'low'
  }
  // A fail is only as certain as the weakest input that could have produced a pass.
  if (!spf || dkim.some(verification => verification.unverifiable)) return 'low'
  return spfInputs?.confidence === 'low' ? 'medium' : 'high'
}

function spfSteps(result: string): string[] {
  switch (result) {
    case 'pass': return ['Remember that SPF pass only covers the envelope sender, which recipients do not see; check DMARC alignment with the From domain.']
    case 'fail':
    case 'softfail': return ['Confirm the SPF inputs (client IP and MAIL FROM) in the derivation note; if they are right, the sending server was not authorised by the envelope domain.', 'Compare with the receiver\'s reported SPF result.']
    case 'temperror': return ['Retry the verification later or with another DNS-over-HTTPS provider.']
    case 'permerror': return ['Review the SPF record in the evidence: the domain owner\'s record is broken or exceeds lookup limits.']
    default: return ['Use DKIM and DMARC results and the routing analysis as further evidence.']
  }
}

function dkimSteps(verification: DkimVerification): string[] {
  if (verification.unverifiable) return ['Import the original .eml file (not pasted headers) so the exact body bytes are available for verification.']
  switch (verification.result) {
    case 'pass': return ['Check whether the signing domain (d=) matches or aligns with the visible From domain; a valid signature from an unrelated domain proves little about the sender.']
    case 'fail': return ['Consider whether a mailing list or gateway modified the message (footers, subject tags) before concluding it was tampered with.', 'Compare with the receiver\'s reported DKIM result at delivery time.']
    case 'temperror': return ['Retry the verification later or with another DNS-over-HTTPS provider.']
    case 'policy': return ['Treat the signature as unverified; the signer is using an obsolete algorithm.']
    default: return ['Treat the signature as unverified and rely on other evidence.']
  }
}

function dmarcSteps(evaluation: DmarcEvaluation): string[] {
  switch (evaluation.result) {
    case 'pass': return ['DMARC pass shows the From domain was authenticated; it does not show that the domain itself is trustworthy (look-alike domains can pass DMARC).']
    case 'fail': return ['Treat the visible From address as unauthenticated.', 'Check whether forwarding or a mailing list could explain the failure before concluding spoofing.']
    case 'temperror': return ['Retry the verification later or with another DNS-over-HTTPS provider.']
    default: return ['Without a DMARC policy the From domain has no published authentication requirement; rely on SPF, DKIM and content analysis.']
  }
}
