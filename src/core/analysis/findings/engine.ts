/**
 * Deterministic findings engine. Every finding is produced by a rule in RULES (rules.ts);
 * the triggering conditions are documented next to each producer below so sample
 * expectations stay predictable. Severity is the rule default unless a documented
 * adjustment applies:
 *
 * Severity adjustments
 * - URL / attachment / identity findings take the highest severity of the underlying
 *   indicators or issues (which may be lower than the default, e.g. a data:image in <img> is low).
 * - auth.dkim-fail is lowered to low when another relied-upon DKIM result passes.
 * - auth.verified-spf-fail is low for a verified softfail, medium for fail.
 * - auth.verified-dkim-fail is lowered to low when another verified signature passes.
 * - auth.verified-dmarc-fail is lowered to medium when the published policy has the RFC 9989
 *   testing flag (t=y) or p=none.
 * - Critical escalation (escalateCritical): a DMARC failure finding is raised to critical ONLY when
 *   three independent strong signals coincide:
 *     1. authentication: auth.verified-dmarc-fail, or auth.dmarc-fail reported by a trusted authserv-id;
 *     2. identity: identity.lookalike-domain or urls.confusable at high severity;
 *     3. payload: a high-severity potentially-malicious URL finding (anchor-mismatch, userinfo,
 *        dangerous-scheme, confusable) or an executable/double-extension attachment.
 *   No other rule ever produces 'critical'.
 */
import type { EmailMessage } from '../../email/models/email'
import { getHeaders } from '../../email/models/email'
import { reliedResults } from '../authentication/analyse'
import { duplicateSingletons } from '../headers/inspect'
import { RULES } from '../rules'
import type { RuleId } from '../rules'
import type {
  AnalyserSection, AttachmentAnalysis, AuthResultEntry, AuthenticationAnalysis, Confidence, Finding, FindingCategory,
  HeaderInspection, IdentityAnalysis, RoutingAnalysis, Severity, UrlAnalysis,
} from '../types'
import { RULE_GUIDANCE } from './guidance'

export const SEVERITY_ORDER: Severity[] = ['informational', 'low', 'medium', 'high', 'critical']
export function severityRank(severity: Severity): number {
  return SEVERITY_ORDER.indexOf(severity)
}
function maxSeverity(values: Severity[], fallback: Severity): Severity {
  return values.length ? values.reduce((a, b) => (severityRank(b) > severityRank(a) ? b : a)) : fallback
}

const SECTION_FOR_CATEGORY: Record<FindingCategory, AnalyserSection> = {
  parsing: 'raw', headers: 'headers', routing: 'routing', authentication: 'authentication', identity: 'identity', urls: 'urls', attachments: 'overview',
}

export interface FindingDraft {
  ruleId: RuleId
  description: string
  evidence: string[]
  confidence: Confidence
  severity?: Severity
  limitations?: string[]
  whyItMatters?: string
  recommendedAction?: string
}

/** Turns drafts into findings with stable ids (`ruleId#n`, numbered per rule in production order). */
export function materialise(drafts: FindingDraft[]): Finding[] {
  const counters = new Map<string, number>()
  return drafts.map(draft => {
    const rule = RULES[draft.ruleId]
    const guidance = RULE_GUIDANCE[draft.ruleId]
    const n = (counters.get(draft.ruleId) ?? 0) + 1
    counters.set(draft.ruleId, n)
    return {
      id: `${draft.ruleId}#${n}`,
      ruleId: draft.ruleId,
      title: rule.title,
      severity: draft.severity ?? rule.defaultSeverity,
      kind: rule.kind,
      category: rule.category,
      description: draft.description,
      evidence: draft.evidence,
      whyItMatters: draft.whyItMatters ?? guidance.why,
      confidence: draft.confidence,
      limitations: [...(draft.limitations ?? []), ...(guidance.limitations ?? [])],
      recommendedAction: draft.recommendedAction ?? guidance.action,
      section: SECTION_FOR_CATEGORY[rule.category],
    }
  })
}

// ---------------------------------------------------------------------------
// Parsing and header findings
// ---------------------------------------------------------------------------

const CORE_FIELDS = ['from', 'to', 'date', 'message-id', 'received']

/**
 * - parse.incomplete-headers: no headers at all, or at least two of From/To/Date/Message-ID/Received missing.
 * - parse.malformed-header: parser warnings header.malformed-line / header.orphan-continuation.
 * - parse.limit-reached: any `limit.*` warning, truncated body, or the URL cap being reached.
 * - headers.multiple-from: more than one From field (or one field with several addresses).
 * - headers.missing-from / missing-message-id / missing-date (absent or unparseable Date).
 * - headers.future-date: Date more than FUTURE_DATE_TOLERANCE_SECONDS (1 hour) after the analysis time.
 * - headers.duplicate-singleton: Sender, Reply-To, To, Cc, Subject, Message-ID, Date... repeated (From excluded).
 */
export function headerFindings(message: EmailMessage, headers: HeaderInspection[], urls: UrlAnalysis, now: string): FindingDraft[] {
  const drafts: FindingDraft[] = []
  const missing = CORE_FIELDS.filter(key => !getHeaders(message, key).length)
  if (!message.headers.length || missing.length >= 2) {
    drafts.push({
      ruleId: 'parse.incomplete-headers',
      description: message.headers.length
        ? `Several fields normally present in a delivered message are absent: ${missing.join(', ')}.`
        : 'No header fields could be read from the input.',
      evidence: missing.map(key => `${key}: absent`),
      confidence: 'high',
    })
  }
  const malformed = message.warnings.filter(warning => warning.code === 'header.malformed-line' || warning.code === 'header.orphan-continuation')
  if (malformed.length) {
    drafts.push({ ruleId: 'parse.malformed-header', description: `${malformed.length} header line(s) did not follow the "Name: value" syntax.`, evidence: malformed.map(w => w.message).slice(0, 10), confidence: 'high' })
  }
  const limits = message.warnings.filter(warning => warning.code.startsWith('limit.'))
  const limitEvidence = limits.map(w => w.message)
  if (message.body.truncated && !limits.some(w => w.code === 'limit.maxBodyChars')) limitEvidence.push('The body was truncated because of a size limit.')
  if (urls.limitReached) limitEvidence.push(`Only the first ${urls.urls.length} distinct URLs were analysed (URL limit reached).`)
  if (limitEvidence.length) {
    drafts.push({ ruleId: 'parse.limit-reached', description: 'A configured resource limit was reached, so part of the message was not analysed.', evidence: limitEvidence, confidence: 'high' })
  }

  const fromFields = getHeaders(message, 'from')
  if (fromFields.length > 1 || message.from.length > 1) {
    drafts.push({
      ruleId: 'headers.multiple-from',
      description: fromFields.length > 1 ? `The message has ${fromFields.length} From fields.` : `The From field contains ${message.from.length} author addresses.`,
      evidence: fromFields.map(field => `${field.name}: ${field.value}`),
      confidence: 'high',
    })
  } else if (!fromFields.length && message.headers.length) {
    drafts.push({ ruleId: 'headers.missing-from', description: 'There is no From field, so the author cannot be identified and DMARC cannot be applied.', evidence: ['From: absent'], confidence: 'high' })
  }
  if (message.headers.length && !getHeaders(message, 'message-id').length) {
    drafts.push({ ruleId: 'headers.missing-message-id', description: 'There is no Message-ID field.', evidence: ['Message-ID: absent'], confidence: 'high' })
  }
  const dateFields = getHeaders(message, 'date')
  if (message.headers.length && (!dateFields.length || !message.date?.valid)) {
    drafts.push({
      ruleId: 'headers.missing-date',
      description: dateFields.length ? `The Date value "${dateFields[0].value}" could not be parsed.` : 'There is no Date field.',
      evidence: dateFields.length ? [`Date: ${dateFields[0].value}`] : ['Date: absent'],
      confidence: 'high',
    })
  } else if (message.date?.valid && message.date.iso) {
    const nowMs = Date.parse(now)
    const dateMs = Date.parse(message.date.iso)
    if (Number.isFinite(nowMs) && dateMs - nowMs > 60 * 60 * 1000) {
      drafts.push({
        ruleId: 'headers.future-date',
        description: `The Date (${message.date.iso}) is later than the analysis time (${now}).`,
        evidence: [`Date: ${message.date.raw}`],
        confidence: 'medium',
        limitations: ['An incorrect clock on the sending computer is the most common cause.'],
      })
    }
  }
  for (const duplicate of duplicateSingletons(message)) {
    if (duplicate.key === 'from') continue
    const inspection = headers.find(h => h.key === duplicate.key)
    drafts.push({
      ruleId: 'headers.duplicate-singleton',
      description: `${duplicate.name} appears ${duplicate.count} times; RFC 5322 allows it only once. Different software may display different copies.`,
      evidence: (inspection?.occurrences ?? []).map(o => `${duplicate.name}: ${o.value}`),
      confidence: 'high',
    })
  }
  return drafts
}

// ---------------------------------------------------------------------------
// Routing findings
// ---------------------------------------------------------------------------

/**
 * One finding per routing warning code:
 * no-received → routing.no-received; unparseable-hop/missing-timestamp → routing.unparseable-hop;
 * timestamp-order/future-timestamp → routing.timestamp-order; large-delay → routing.large-delay;
 * private-ip → routing.private-ip; hostname-mismatch → routing.hostname-mismatch.
 * 'unexpected-pattern' (very many hops) is reported in routing only.
 */
export function routingFindings(routing: RoutingAnalysis): FindingDraft[] {
  const groups: { ruleId: RuleId; codes: string[]; description: string; confidence: Confidence }[] = [
    { ruleId: 'routing.no-received', codes: ['no-received'], description: 'There are no Received fields, so the delivery path cannot be reconstructed.', confidence: 'high' },
    { ruleId: 'routing.unparseable-hop', codes: ['unparseable-hop', 'missing-timestamp'], description: 'One or more Received fields could not be fully interpreted.', confidence: 'high' },
    { ruleId: 'routing.timestamp-order', codes: ['timestamp-order', 'future-timestamp'], description: 'Received timestamps are not in a plausible chronological order.', confidence: 'medium' },
    { ruleId: 'routing.large-delay', codes: ['large-delay'], description: 'There is an unusually long delay between hops.', confidence: 'medium' },
    { ruleId: 'routing.private-ip', codes: ['private-ip'], description: 'The route includes private or reserved IP addresses.', confidence: 'high' },
    { ruleId: 'routing.hostname-mismatch', codes: ['hostname-mismatch'], description: 'A sending host introduced itself with a name that differs from its reverse DNS.', confidence: 'medium' },
  ]
  const drafts: FindingDraft[] = []
  for (const group of groups) {
    const warnings = routing.warnings.filter(w => group.codes.includes(w.code))
    if (!warnings.length) continue
    const untrustedOnly = group.ruleId !== 'routing.no-received' && warnings.every(w => w.hopNumbers.length && w.hopNumbers.every(n => routing.hops.find(h => h.hopNumber === n)?.trust === 'untrusted'))
    drafts.push({
      ruleId: group.ruleId,
      description: group.description,
      evidence: warnings.map(w => w.message),
      confidence: untrustedOnly && group.confidence === 'high' ? 'medium' : group.confidence,
      limitations: untrustedOnly ? ['The affected hops are below the trust boundary; their content could have been written by the sender.'] : [],
    })
  }
  return drafts
}

// ---------------------------------------------------------------------------
// Authentication findings
// ---------------------------------------------------------------------------

const ERRORS = ['temperror', 'permerror']

function entryEvidence(entry: AuthResultEntry): string[] {
  const evidence = [`${entry.protocol}=${entry.result}${entry.evaluatedDomain ? ` (domain ${entry.evaluatedDomain})` : ''}${entry.authservId ? ` reported by ${entry.authservId}` : ''}`]
  if (entry.reason) evidence.push(`reason: ${entry.reason}`)
  if (entry.sourceHeaderName && entry.sourceHeader) evidence.push(`${entry.sourceHeaderName}: ${entry.sourceHeader.length > 300 ? `${entry.sourceHeader.slice(0, 300)}…` : entry.sourceHeader}`)
  return [...evidence, ...entry.evidence.slice(0, 5)]
}

function trustNote(entry: AuthResultEntry): string[] {
  if (entry.sourceType !== 'reported') return entry.limitations
  return [
    entry.reporterTrust === 'trusted'
      ? `Reported by ${entry.authservId}, which is in your trusted authserv-id list; MailTrace has not re-verified it.`
      : `Reported by ${entry.authservId ?? 'an unidentified server'}, which is not in your trusted authserv-id list; the header could have been added by anyone along the path, including the sender.`,
  ]
}

/**
 * Authentication rules (results "relied upon" = independently verified results when available
 * for that protocol, otherwise the primary reported Authentication-Results; see reliedResults):
 * - auth.no-results: no reported SPF/DKIM/DMARC results and no verification.
 * - auth.untrusted-reporter: reported results exist but none is from a trusted authserv-id (no verification).
 * - auth.spf-fail / auth.spf-softfail / auth.spf-error: relied reported SPF fail / softfail / temperror|permerror.
 * - auth.dkim-fail: a relied reported DKIM result is fail (low when another relied DKIM result passes).
 * - auth.dmarc-fail: relied reported DMARC result is fail.
 * - auth.alignment-failure: at least one identifier authenticated (pass) but none aligns with the From domain.
 * - auth.dkim-unverified-signature: DKIM-Signature present and no independent DKIM verification.
 * - auth.arc-present: any ARC header.
 * - auth.verified-spf-fail: verified SPF fail (medium) or softfail (low).
 * - auth.verified-dkim-pass / auth.verified-dkim-fail: per verified signature.
 * - auth.verified-dmarc-fail: verified DMARC fail (medium if policy is p=none or t=y).
 * - auth.verification-inconclusive: verification errors, or temperror/permerror verified results.
 */
export function authenticationFindings(auth: AuthenticationAnalysis): FindingDraft[] {
  const drafts: FindingDraft[] = []
  const verification = auth.verification
  const reportedAll = [...auth.spf, ...auth.dkim, ...auth.dmarc].filter(entry => entry.sourceType === 'reported')

  if (!reportedAll.length && !verification) {
    drafts.push({
      ruleId: 'auth.no-results',
      description: 'No Authentication-Results or Received-SPF fields are present and no independent verification was performed.',
      evidence: ['Authentication-Results: absent', 'Received-SPF: absent'],
      confidence: 'high',
    })
  } else if (reportedAll.length && !verification && !reportedAll.some(entry => entry.reporterTrust === 'trusted')) {
    const ids = [...new Set(reportedAll.map(entry => entry.authservId ?? '(none)'))]
    drafts.push({
      ruleId: 'auth.untrusted-reporter',
      description: `Authentication results were reported by ${ids.join(', ')}, none of which is configured as a trusted authserv-id.`,
      evidence: ids.map(id => `authserv-id: ${id}`),
      confidence: 'high',
      limitations: ['Configure your own receiving servers\' authserv-id in settings to treat their results as trusted.'],
    })
  }

  const spf = reliedResults(auth, 'spf')
  const dkim = reliedResults(auth, 'dkim')
  const dmarc = reliedResults(auth, 'dmarc')

  for (const entry of spf) {
    if (entry.sourceType === 'reported') {
      const ruleId: RuleId | undefined = entry.result === 'fail' ? 'auth.spf-fail' : entry.result === 'softfail' ? 'auth.spf-softfail' : ERRORS.includes(entry.result) ? 'auth.spf-error' : undefined
      if (ruleId) drafts.push({ ruleId, description: `SPF result "${entry.result}" was reported for ${entry.evaluatedDomain ?? 'the envelope sender'}. ${entry.explanation}`, evidence: entryEvidence(entry), confidence: entry.confidence, limitations: trustNote(entry) })
    } else if (entry.sourceType === 'independently-verified') {
      if (entry.result === 'fail' || entry.result === 'softfail') {
        drafts.push({ ruleId: 'auth.verified-spf-fail', severity: entry.result === 'softfail' ? 'low' : 'medium', description: `Independent SPF evaluation returned "${entry.result}" for ${entry.evaluatedDomain ?? 'the envelope sender'}. ${entry.explanation}`, evidence: entryEvidence(entry), confidence: entry.confidence, limitations: entry.limitations })
      } else if (ERRORS.includes(entry.result)) {
        drafts.push({ ruleId: 'auth.verification-inconclusive', description: `Independent SPF evaluation ended with ${entry.result}. ${entry.explanation}`, evidence: entryEvidence(entry), confidence: 'high', limitations: entry.limitations })
      }
    }
  }

  const dkimPass = dkim.some(entry => entry.result === 'pass')
  for (const entry of dkim) {
    if (entry.sourceType === 'reported' && entry.result === 'fail') {
      drafts.push({ ruleId: 'auth.dkim-fail', severity: dkimPass ? 'low' : undefined, description: `DKIM result "fail" was reported for ${entry.evaluatedDomain ?? 'a signature'}.${dkimPass ? ' Another DKIM result passed, so this failure alone has limited impact.' : ''} ${entry.explanation}`, evidence: entryEvidence(entry), confidence: entry.confidence, limitations: trustNote(entry) })
    } else if (entry.sourceType === 'independently-verified') {
      if (entry.result === 'pass') {
        drafts.push({ ruleId: 'auth.verified-dkim-pass', description: `The DKIM signature from ${entry.evaluatedDomain ?? 'the signing domain'} was cryptographically verified. This proves the signed content has not changed since that domain signed it; it does not prove the domain is trustworthy.`, evidence: entryEvidence(entry), confidence: 'high', limitations: entry.limitations })
      } else if (entry.result === 'fail') {
        drafts.push({ ruleId: 'auth.verified-dkim-fail', severity: dkimPass ? 'low' : undefined, description: `DKIM verification failed for ${entry.evaluatedDomain ?? 'a signature'}. ${entry.explanation}`, evidence: entryEvidence(entry), confidence: entry.confidence, limitations: [...entry.limitations, 'Mailing lists and gateways that modify messages legitimately break DKIM signatures.'] })
      } else if (ERRORS.includes(entry.result) || entry.result === 'neutral') {
        drafts.push({ ruleId: 'auth.verification-inconclusive', description: `DKIM verification for ${entry.evaluatedDomain ?? 'a signature'} was inconclusive (${entry.result}). ${entry.explanation}`, evidence: entryEvidence(entry), confidence: 'high', limitations: entry.limitations })
      }
    }
  }

  for (const entry of dmarc) {
    if (entry.sourceType === 'reported' && entry.result === 'fail') {
      drafts.push({ ruleId: 'auth.dmarc-fail', description: `DMARC result "fail" was reported for ${entry.evaluatedDomain ?? 'the From domain'}. ${entry.explanation}`, evidence: entryEvidence(entry), confidence: entry.confidence, limitations: trustNote(entry) })
    } else if (entry.sourceType === 'independently-verified') {
      if (entry.result === 'fail') {
        const policy = auth.verification?.policy
        const relaxedPolicy = !!policy && (policy.testing || policy.policy === 'none')
        drafts.push({
          ruleId: 'auth.verified-dmarc-fail',
          severity: relaxedPolicy ? 'medium' : undefined,
          description: `Independent DMARC evaluation failed for ${entry.evaluatedDomain ?? 'the From domain'}: no authenticated identifier aligned with the author domain.${relaxedPolicy ? ` The domain's policy is ${policy?.testing ? 'in testing mode (t=y)' : 'p=none (monitoring only)'}, so receivers are not asked to act on failures.` : ''} ${entry.explanation}`,
          evidence: entryEvidence(entry),
          confidence: entry.confidence,
          limitations: [...entry.limitations, 'Forwarding and mailing lists can cause legitimate DMARC failures.'],
        })
      } else if (ERRORS.includes(entry.result)) {
        drafts.push({ ruleId: 'auth.verification-inconclusive', description: `DMARC evaluation was inconclusive (${entry.result}). ${entry.explanation}`, evidence: entryEvidence(entry), confidence: 'high', limitations: entry.limitations })
      }
    }
  }
  if (verification?.errors.length) {
    drafts.push({ ruleId: 'auth.verification-inconclusive', description: 'Some independent verification steps could not be completed.', evidence: verification.errors.slice(0, 10), confidence: 'high' })
  }

  const alignment = auth.alignment
  if (alignment.anyAligned === false && alignment.checks.some(check => check.authenticated === true)) {
    const passed = alignment.checks.filter(check => check.authenticated === true)
    drafts.push({
      ruleId: 'auth.alignment-failure',
      description: `${passed.map(check => `${check.identifier.toUpperCase()} passed for ${check.domain ?? 'an unknown domain'}`).join('; ')}, but none of these domains aligns with the From domain ${alignment.authorDomain}. ${alignment.explanation}`,
      evidence: alignment.checks.map(check => `${check.identifier.toUpperCase()} ${check.domain ?? '(no domain)'}: authenticated=${String(check.authenticated)}, relaxed alignment=${String(check.relaxed)} (${check.basis})`),
      confidence: alignment.organizationalDomainMethod === 'dns-tree-walk' && passed.every(check => check.basis === 'independently-verified') ? 'high' : 'medium',
      limitations: alignment.limitations,
    })
  }

  if (auth.dkimSignatures.length && !verification?.dkim.length) {
    drafts.push({
      ruleId: 'auth.dkim-unverified-signature',
      description: `${auth.dkimSignatures.length} DKIM signature(s) present (${auth.dkimSignatures.map(s => `d=${s.domain ?? '?'} s=${s.selector ?? '?'}`).join(', ')}) but not cryptographically verified by MailTrace.`,
      evidence: auth.dkimSignatures.map(s => `DKIM-Signature #${s.headerIndex}: d=${s.domain ?? '?'}; s=${s.selector ?? '?'}; a=${s.algorithm ?? '?'}`),
      confidence: 'high',
    })
  }
  if (auth.arc.length) {
    drafts.push({
      ruleId: 'auth.arc-present',
      description: 'ARC headers show that an intermediary (forwarder, mailing list or security gateway) recorded authentication results it saw.',
      evidence: auth.arc.slice(0, 6).map(entry => `${entry.sourceHeaderName ?? 'ARC'}: ${entry.result}${entry.authservId ? ` (${entry.authservId})` : ''}`),
      confidence: 'high',
      limitations: ['ARC results are only meaningful if you trust the intermediary that added them; MailTrace does not validate ARC chains.'],
    })
  }
  return drafts
}

// ---------------------------------------------------------------------------
// Identity, URL and attachment findings
// ---------------------------------------------------------------------------

/** Each identity issue becomes one finding with the issue's severity and confidence. */
export function identityFindings(identity: IdentityAnalysis): FindingDraft[] {
  return identity.issues.map(issue => ({
    ruleId: issue.ruleId,
    severity: issue.severity,
    description: issue.description,
    evidence: issue.evidence,
    confidence: issue.confidence,
    whyItMatters: issue.significance,
    limitations: issue.legitimateExplanations.length ? [`Possible legitimate explanations: ${issue.legitimateExplanations.join(' ')}`] : [],
  }))
}

/** One finding per URL indicator rule, listing every affected URL; severity is the highest indicator severity. */
export function urlFindings(urls: UrlAnalysis): FindingDraft[] {
  const byRule = new Map<RuleId, { severity: Severity[]; evidence: string[] }>()
  for (const url of urls.urls) {
    for (const ind of url.indicators) {
      const entry = byRule.get(ind.ruleId) ?? { severity: [], evidence: [] }
      entry.severity.push(ind.severity)
      entry.evidence.push(`${url.original.length > 200 ? `${url.original.slice(0, 200)}…` : url.original} — ${ind.explanation}`)
      byRule.set(ind.ruleId, entry)
    }
  }
  return [...byRule.entries()].map(([ruleId, entry]) => ({
    ruleId,
    severity: maxSeverity(entry.severity, RULES[ruleId].defaultSeverity),
    description: `${entry.evidence.length} link${entry.evidence.length === 1 ? '' : 's'}: ${RULES[ruleId].title.toLowerCase()}.`,
    evidence: entry.evidence.slice(0, 20),
    confidence: 'high' as Confidence,
    limitations: ['MailTrace analyses the URL text only; it never visits links, so the content behind them is unknown.'],
  }))
}

/** One finding per attachment indicator rule, listing every affected attachment. */
export function attachmentFindings(attachments: AttachmentAnalysis[]): FindingDraft[] {
  const byRule = new Map<RuleId, { severity: Severity[]; evidence: string[] }>()
  for (const item of attachments) {
    for (const ind of item.indicators) {
      const entry = byRule.get(ind.ruleId) ?? { severity: [], evidence: [] }
      entry.severity.push(ind.severity)
      entry.evidence.push(`${item.attachment.filename || '(unnamed)'} (${item.attachment.mimeType || 'no type'}) — ${ind.explanation}`)
      byRule.set(ind.ruleId, entry)
    }
  }
  return [...byRule.entries()].map(([ruleId, entry]) => ({
    ruleId,
    severity: maxSeverity(entry.severity, RULES[ruleId].defaultSeverity),
    description: `${entry.evidence.length} attachment${entry.evidence.length === 1 ? '' : 's'}: ${RULES[ruleId].title.toLowerCase()}.`,
    evidence: entry.evidence.slice(0, 20),
    confidence: 'high' as Confidence,
    limitations: ['Only attachment metadata (name, declared type, size) was examined; contents were not opened or scanned.'],
  }))
}

// ---------------------------------------------------------------------------
// Escalation and ordering
// ---------------------------------------------------------------------------

const STRONG_URL_RULES: RuleId[] = ['urls.anchor-mismatch', 'urls.userinfo', 'urls.dangerous-scheme', 'urls.confusable']
const STRONG_ATTACHMENT_RULES: RuleId[] = ['attachments.executable', 'attachments.double-extension']

/** Applies the documented critical escalation (see file header). Returns new finding objects. */
export function escalateCritical(findings: Finding[]): Finding[] {
  const strongAuth = findings.find(f => f.ruleId === 'auth.verified-dmarc-fail' && severityRank(f.severity) >= severityRank('high'))
    ?? findings.find(f => f.ruleId === 'auth.dmarc-fail' && f.confidence === 'high')
  if (!strongAuth) return findings
  const identity = findings.find(f => (f.ruleId === 'identity.lookalike-domain' || f.ruleId === 'urls.confusable') && severityRank(f.severity) >= severityRank('high'))
  const payload = findings.find(f => f !== identity && severityRank(f.severity) >= severityRank('high') && (STRONG_URL_RULES.includes(f.ruleId) || STRONG_ATTACHMENT_RULES.includes(f.ruleId)))
  if (!identity || !payload) return findings
  return findings.map(f => f === strongAuth
    ? {
        ...f,
        severity: 'critical' as Severity,
        description: `${f.description} Escalated to critical because it coincides with independent strong signals: ${identity.title.toLowerCase()} (${identity.ruleId}) and ${payload.title.toLowerCase()} (${payload.ruleId}).`,
        evidence: [...f.evidence, `Corroborating findings: ${identity.id}, ${payload.id}`],
      }
    : f)
}

const CATEGORY_ORDER: FindingCategory[] = ['authentication', 'identity', 'urls', 'attachments', 'headers', 'routing', 'parsing']

/** Sorts by severity (highest first), then category order, then id, for deterministic output. */
export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => severityRank(b.severity) - severityRank(a.severity)
    || CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

export interface FindingInputs {
  message: EmailMessage
  headers: HeaderInspection[]
  routing: RoutingAnalysis
  authentication: AuthenticationAnalysis
  identity: IdentityAnalysis
  urls: UrlAnalysis
  attachments: AttachmentAnalysis[]
  now: string
}

export function buildFindings(input: FindingInputs): Finding[] {
  const drafts = [
    ...headerFindings(input.message, input.headers, input.urls, input.now),
    ...routingFindings(input.routing),
    ...authenticationFindings(input.authentication),
    ...identityFindings(input.identity),
    ...urlFindings(input.urls),
    ...attachmentFindings(input.attachments),
  ]
  return sortFindings(escalateCritical(materialise(drafts)))
}

/** Replaces authentication findings (used after independent verification) and re-applies escalation. */
export function rebuildAuthenticationFindings(findings: Finding[], auth: AuthenticationAnalysis): Finding[] {
  const others = findings
    .filter(f => f.category !== 'authentication')
    .map(f => ({ ...f }))
  const authFindings = materialise(authenticationFindings(auth))
  return sortFindings(escalateCritical([...authFindings, ...others]))
}
