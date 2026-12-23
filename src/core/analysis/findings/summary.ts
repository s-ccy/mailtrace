import type { EmailMessage } from '../../email/models/email'
import type { AnalysisResult, Assessment, Finding, InvestigationSummary, Severity } from '../types'
import { severityRank } from './engine'

/** Points added per finding by severity. */
export const SCORE_WEIGHTS: Record<Severity, number> = { informational: 0, low: 5, medium: 15, high: 30, critical: 50 }
export const SCORE_MAX = 100

export const SCORING_METHOD =
  'Indicator score = sum of finding weights (informational 0, low 5, medium 15, high 30, critical 50), capped at 100. ' +
  'It counts how many and how strong the indicators are; it is not a probability of maliciousness and a low score does not mean the message is safe. ' +
  'Assessment: "highly-suspicious" if any critical finding or high findings in two or more categories; "suspicious" if any high finding or medium findings in two or more categories; ' +
  '"some-indicators" if the score is above zero; "insufficient-evidence" if there is too little header evidence (fewer than three headers, or neither From nor Received) and no low-or-higher finding other than absence/inconclusive ones; otherwise "no-significant-indicators".'

const ASSESSMENT_HEADLINES: Record<Assessment, string> = {
  'highly-suspicious': 'Multiple strong indicators of a potentially malicious message',
  suspicious: 'Suspicious indicators found',
  'some-indicators': 'Some indicators worth reviewing',
  'no-significant-indicators': 'No significant indicators found by the available checks',
  'insufficient-evidence': 'Insufficient evidence for an assessment',
}

export function scoreFindings(findings: Finding[]): number {
  return Math.min(SCORE_MAX, findings.reduce((total, finding) => total + SCORE_WEIGHTS[finding.severity], 0))
}

export function assess(findings: Finding[], message: Pick<EmailMessage, 'headers' | 'from'>): Assessment {
  const atLeast = (severity: Severity) => findings.filter(f => severityRank(f.severity) >= severityRank(severity))
  const categories = (list: Finding[]) => new Set(list.map(f => f.category)).size
  const high = atLeast('high')
  const medium = atLeast('medium')
  if (findings.some(f => f.severity === 'critical') || categories(high) >= 2) return 'highly-suspicious'
  if (high.length || categories(medium) >= 2) return 'suspicious'
  const thin = message.headers.length < 3 || (!message.from.length && !message.headers.some(h => h.key === 'received'))
  // Absence-type findings (kind inconclusive/informational, e.g. "From is missing") do not count as indicators here.
  const indicative = atLeast('low').filter(f => f.kind !== 'inconclusive' && f.kind !== 'informational')
  if (thin && !indicative.length) return 'insufficient-evidence'
  if (scoreFindings(findings) > 0) return 'some-indicators'
  return 'no-significant-indicators'
}

export function buildSummary(result: Pick<AnalysisResult, 'findings' | 'authentication' | 'routing' | 'urls' | 'attachments' | 'missingChecks'>, message: EmailMessage): InvestigationSummary {
  const findings = result.findings
  const counts: Record<Severity, number> = { informational: 0, low: 0, medium: 0, high: 0, critical: 0 }
  for (const finding of findings) counts[finding.severity]++
  const assessment = assess(findings, message)
  const value = scoreFindings(findings)

  const explanation: string[] = []
  const notable = findings.filter(f => severityRank(f.severity) >= severityRank('medium'))
  if (notable.length) {
    explanation.push(`${notable.length} finding${notable.length === 1 ? '' : 's'} of medium severity or higher:`)
    for (const finding of notable.slice(0, 8)) explanation.push(`${finding.title} (${finding.severity}, ${finding.confidence} confidence).`)
    if (notable.length > 8) explanation.push(`…and ${notable.length - 8} more.`)
  } else if (findings.some(f => f.severity === 'low')) {
    explanation.push('Only low-severity indicators were found; each has common legitimate explanations.')
  } else {
    explanation.push('No indicators above informational level were found by the checks that could be performed.')
  }
  const alignment = result.authentication.alignment
  if (alignment.anyAligned === true) explanation.push(`Authentication: at least one authenticated identifier aligns with the From domain ${alignment.authorDomain} (${result.authentication.verification ? 'using independently verified results' : 'based on reported results'}).`)
  else if (alignment.anyAligned === false) explanation.push(`Authentication: no authenticated identifier aligns with the From domain ${alignment.authorDomain ?? ''}.`.replace(' .', '.'))
  explanation.push('This assessment summarises technical indicators. It is not a verdict that the message is safe or malicious.')

  const uncertainty: string[] = []
  const auth = result.authentication
  const reported = [...auth.spf, ...auth.dkim, ...auth.dmarc].filter(e => e.sourceType === 'reported')
  if (!auth.verification) {
    uncertainty.push(reported.length
      ? 'Authentication results are reported claims and were not independently verified.'
      : 'No authentication results were available and none were independently verified.')
    if (reported.length && !reported.some(e => e.reporterTrust === 'trusted')) uncertainty.push('No reported result comes from a trusted authserv-id; configure your trust boundary to strengthen conclusions.')
  } else if (auth.verification.errors.length) {
    uncertainty.push('Some independent verification steps failed; see the authentication section.')
  }
  if (auth.verification) uncertainty.push('Independent verification uses current DNS records, which may differ from those at delivery time.')
  if (alignment.organizationalDomainMethod === 'psl-approximation') uncertainty.push('Organizational Domains were approximated with the Public Suffix List rather than an RFC 9989 DNS tree walk.')
  if (!message.headers.some(h => h.key === 'received')) uncertainty.push('There are no Received headers, so the delivery route is unknown.')
  if (result.routing.trustBoundary.trustedTopHops === 0 && !result.routing.trustBoundary.trustedHostSuffixes.length) uncertainty.push('No trust boundary is configured, so every Received header is of unknown reliability.')
  if (!message.body.available) uncertainty.push('No message body was available, so links and content were not analysed.')
  if (message.body.truncated || result.urls.limitReached) uncertainty.push('A processing limit was reached; part of the content was not analysed.')
  if (result.attachments.length) uncertainty.push('Attachments were assessed from metadata only; their contents were not inspected.')
  if (result.urls.urls.length) uncertainty.push('Links were analysed as text only; their destinations were never visited.')

  return {
    assessment,
    headline: ASSESSMENT_HEADLINES[assessment],
    explanation,
    uncertainty,
    counts,
    score: { value, max: SCORE_MAX, method: SCORING_METHOD },
  }
}
