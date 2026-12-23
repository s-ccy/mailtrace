import type { EmailMessage } from '../email/models/email'
import { getHeader } from '../email/models/email'
import { domainOfIdentity } from './dmarc/alignment'
import { mapMitre } from '../mitre/map'
import { alignmentWithVerification, analyseAuthentication, authorDomainOf } from './authentication/analyse'
import { analyseAttachments } from './attachments/analyse'
import { buildFindings, rebuildAuthenticationFindings } from './findings/engine'
import { missingChecks } from './findings/missing'
import { buildSummary } from './findings/summary'
import { inspectHeaders } from './headers/inspect'
import { analyseIdentity } from './identity/analyse'
import { analyseRouting } from './routing/analyse'
import type { AnalysisOptions, AnalysisResult, EmailOverview, IndependentVerification } from './types'
import { analyseUrls } from './urls/analyse'

/** Version of the analysis rules; included in every result and report. */
export const ENGINE_VERSION = '1.0.0'

function addressText(list: EmailMessage['from']): string | undefined {
  if (!list.length) return undefined
  return list.map(a => (a.displayName ? `${a.displayName} <${a.address || a.raw}>` : a.address || a.raw)).join(', ')
}

export function buildOverview(message: EmailMessage, hopCount: number, urlCount: number): EmailOverview {
  return {
    subject: message.subject,
    from: addressText(message.from),
    to: addressText(message.to),
    date: message.date,
    messageId: message.messageId ?? getHeader(message, 'message-id')?.value,
    format: message.source.format,
    headerCount: message.headers.length,
    hopCount,
    urlCount,
    attachmentCount: message.attachments.length,
    bodyAvailable: message.body.available,
    rawBodyAvailable: message.capabilities.rawBody && message.rawBody !== undefined,
  }
}

/**
 * Runs the complete offline analysis. Pure and deterministic for a given message and
 * options (set `options.now` for reproducible output); never performs network access.
 */
export function analyseMessage(message: EmailMessage, options: AnalysisOptions): AnalysisResult {
  const now = options.now ?? new Date().toISOString()
  const opts = { ...options, now }
  const headers = inspectHeaders(message, opts)
  const routing = analyseRouting(message, opts)
  const authentication = analyseAuthentication(message, opts)
  const author = authorDomainOf(message).domain
  const urls = analyseUrls(message, { maxUrls: options.maxUrls, referenceDomains: author ? [author] : [] })
  const extraDomains = [...new Set(urls.urls.map(u => u.registrableDomain).filter((d): d is string => !!d))]
    .map(domain => ({ domain, source: 'Link in the message' }))
  const identity = analyseIdentity(message, authentication, { extraDomains })
  const attachments = analyseAttachments(message.attachments)
  const findings = buildFindings({ message, headers, routing, authentication, identity, urls, attachments, now })
  const partial = { authentication, routing, urls, attachments, findings }
  const checks = missingChecks(message, partial)
  const summary = buildSummary({ ...partial, missingChecks: checks }, message)
  return {
    engineVersion: ENGINE_VERSION,
    analysedAt: now,
    messageId: message.id,
    source: message.source,
    overview: buildOverview(message, routing.hops.length, urls.urls.length),
    headers,
    routing,
    authentication,
    identity,
    urls,
    attachments,
    findings,
    mitre: mapMitre(findings, { urls }),
    summary,
    missingChecks: checks,
    parsingWarnings: message.warnings.map(w => w.message),
  }
}

/**
 * Attaches independent (online) verification results and recomputes everything that
 * depends on them: alignment (verified results + DNS tree-walk Organizational Domain),
 * identity fields, authentication findings, MITRE mapping, summary and missing checks.
 * Idempotent: applying the same verification twice gives the same result.
 * `message` is optional; without it, header-derived inputs are taken from the existing result.
 */
export function applyVerification(result: AnalysisResult, verification: IndependentVerification, message?: EmailMessage): AnalysisResult {
  const previous = result.authentication
  const authorDomain = previous.alignment.authorDomain
  const fallbackSpf = domainOfIdentity(message?.returnPath?.address) ?? previous.alignment.checks.find(c => c.identifier === 'spf')?.domain
  const base = { ...previous, verification }
  const alignment = alignmentWithVerification(base, verification, authorDomain, fallbackSpf)
  const notes = previous.notes.filter(note => !note.startsWith('Independent verification'))
  notes.unshift(`Independent verification was performed at ${verification.performedAt} using ${verification.resolver}. Verified results take precedence over reported ones; current DNS records may differ from those at delivery time.`)
  const authentication = { ...base, alignment, policy: verification.policy ?? previous.policy, notes }

  const identity = message
    ? analyseIdentity(message, authentication, { extraDomains: [...new Set(result.urls.urls.map(u => u.registrableDomain).filter((d): d is string => !!d))].map(domain => ({ domain, source: 'Link in the message' })) })
    : refreshIdentityFields(result, authentication)
  const findings = rebuildAuthenticationFindings(result.findings, authentication)
  const partial = { authentication, routing: result.routing, urls: result.urls, attachments: result.attachments, findings }
  const checks = message ? missingChecks(message, partial) : result.missingChecks.filter(c => !/verification|DMARC policy|tree walk/i.test(c.check))
  const summaryMessage = message ?? messageStub(result)
  return {
    ...result,
    authentication,
    identity,
    findings,
    mitre: mapMitre(findings, { urls: result.urls }),
    missingChecks: checks,
    summary: buildSummary({ ...partial, missingChecks: checks }, summaryMessage),
  }
}

function refreshIdentityFields(result: AnalysisResult, auth: AnalysisResult['authentication']): AnalysisResult['identity'] {
  const fields = result.identity.fields.filter(f => f.field !== 'SPF identity' && f.field !== 'DKIM signing domain' && f.field !== 'DMARC author domain')
  const spf = auth.verification?.spf
  if (spf?.evaluatedDomain) fields.push({ field: 'SPF identity', address: spf.evaluatedIdentity, domain: spf.evaluatedDomain, source: 'SPF result (independently verified)' })
  else fields.push(...result.identity.fields.filter(f => f.field === 'SPF identity'))
  const verifiedDkim = auth.verification?.dkim.filter(d => d.evaluatedDomain) ?? []
  if (verifiedDkim.length) for (const d of verifiedDkim) fields.push({ field: 'DKIM signing domain', domain: d.evaluatedDomain, source: `DKIM result ${d.result} (independently verified)` })
  else fields.push(...result.identity.fields.filter(f => f.field === 'DKIM signing domain'))
  fields.push(...result.identity.fields.filter(f => f.field === 'DMARC author domain').map(f => ({ ...f, organizationalDomain: auth.alignment.authorOrganizationalDomain })))
  return { ...result.identity, fields }
}

/** Minimal message view reconstructed from a result, used only for summary heuristics. */
function messageStub(result: AnalysisResult): EmailMessage {
  const headerKeys = result.headers.flatMap(h => h.occurrences.map(o => ({ key: h.key, name: h.name, raw: o.raw, value: o.value, decoded: o.decoded, index: o.index, line: 0, anomalies: [] })))
  return {
    id: result.messageId,
    source: result.source,
    rawHeaders: '',
    headers: headerKeys,
    from: result.overview.from ? [{ raw: result.overview.from, displayName: '', address: '', localPart: '', domain: result.authentication.alignment.authorDomain ?? '', valid: true, problems: [] }] : [],
    replyTo: [], to: [], cc: [], bcc: [],
    body: { available: result.overview.bodyAvailable, truncated: result.parsingWarnings.some(w => /only the first/.test(w)) },
    mime: [], attachments: result.attachments.map(a => a.attachment), warnings: [],
    capabilities: { headers: true, completeHeaders: false, body: result.overview.bodyAvailable, rawBody: result.overview.rawBodyAvailable, attachments: true, mime: false },
    extractedFields: [],
  }
}

export { DMARC_RFC9989_NOTES } from './authentication/analyse'
export { SCORING_METHOD, SCORE_WEIGHTS } from './findings/summary'
export { RULES, RULE_IDS } from './rules'
