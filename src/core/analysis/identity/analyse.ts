import type { EmailMessage, MailAddress } from '../../email/models/email'
import { getHeader } from '../../email/models/email'
import { RULES } from '../rules'
import type { RuleId } from '../rules'
import { normaliseDomain, organizationalDomainFromPsl } from '../dmarc/alignment'
import { compareLookalike, embeddedDomain, homographCheck } from '../domains'
import type { LookalikeMatch } from '../domains'
import { reliedResults } from '../authentication/analyse'
import type { AuthenticationAnalysis, Confidence, IdentityAnalysis, IdentityField, IdentityIssue, Severity } from '../types'
import { isFreemailDomain } from './freemail'

const LEGITIMATE = {
  service: 'Organisations often send through email service providers, CRM or ticketing systems that use their own domains.',
  list: 'Mailing lists and newsletters commonly rewrite the envelope sender or Reply-To.',
  forwarding: 'Forwarding services and gateways can change envelope and signing domains.',
  delegation: 'Assistants, shared mailboxes and delegated sending set Sender to a different mailbox.',
  replyHandling: 'Support desks and marketing campaigns sometimes route replies to a separate mailbox or domain.',
  ownership: 'Organisations sometimes register several similar domains (for example different suffixes or abbreviations) for legitimate use.',
  idn: 'Internationalised domain names are legitimate for many languages; only mixed or look-alike characters are a concern.',
}

const EMAIL_IN_TEXT = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/

export interface IdentityOptions {
  /** Additional domains to compare against for lookalikes, e.g. registrable domains of extracted URLs. */
  extraDomains?: { domain: string; source: string }[]
}

function field(name: IdentityField['field'], address: MailAddress | undefined, source: string, raw?: string): IdentityField | undefined {
  if (!address) return undefined
  const domain = normaliseDomain(address.domain)
  return {
    field: name,
    raw: raw ?? address.raw,
    displayName: address.displayName || undefined,
    address: address.address || undefined,
    domain,
    organizationalDomain: organizationalDomainFromPsl(domain),
    source,
  }
}

function issue(ruleId: RuleId, partial: Omit<IdentityIssue, 'ruleId' | 'title' | 'severity'> & { severity?: Severity; title?: string }): IdentityIssue {
  return { ruleId, title: partial.title ?? RULES[ruleId].title, severity: partial.severity ?? RULES[ruleId].defaultSeverity, ...partial }
}

/** Severity and confidence by lookalike kind (documented deterministic rule). */
const LOOKALIKE_GRADING: Record<LookalikeMatch['kind'], { severity: Severity; confidence: Confidence }> = {
  substitution: { severity: 'high', confidence: 'high' },
  homograph: { severity: 'high', confidence: 'high' },
  'edit-distance': { severity: 'high', confidence: 'medium' },
  combination: { severity: 'high', confidence: 'medium' },
  'same-name-different-suffix': { severity: 'medium', confidence: 'low' },
}

/**
 * Sender identity consistency (spec section 8). Rules:
 * - identity.sender-mismatch: Sender address differs from the From address.
 * - identity.reply-to-mismatch: a Reply-To address's Organizational Domain differs from From's.
 * - identity.freemail-reply-to: Reply-To uses a free-mail provider while From does not.
 * - identity.return-path-mismatch: non-null Return-Path Organizational Domain differs from From's.
 * - identity.display-name-address: the From display name contains a different email address.
 * - identity.lookalike-domain: the From domain is a homograph (mixed script / whole-script
 *   confusable), or looks like another identity or URL domain (see compareLookalike).
 * - identity.suspicious-subdomain: an identity domain embeds another domain name in its subdomain.
 */
export function analyseIdentity(
  message: Pick<EmailMessage, 'headers' | 'from' | 'sender' | 'replyTo' | 'returnPath'>,
  auth: AuthenticationAnalysis,
  options: IdentityOptions = {},
): IdentityAnalysis {
  const fields: IdentityField[] = []
  const from = message.from[0]
  const push = (value: IdentityField | undefined) => value && fields.push(value)
  push(field('From', from, 'From header', getHeader(message, 'from')?.value))
  push(field('Sender', message.sender, 'Sender header', getHeader(message, 'sender')?.value))
  for (const reply of message.replyTo) push(field('Reply-To', reply, 'Reply-To header'))
  if (message.returnPath) {
    const rp = field('Return-Path', message.returnPath, 'Return-Path header (envelope sender recorded at delivery)', getHeader(message, 'return-path')?.value)
    if (rp && !rp.address) rp.raw = `${rp.raw ?? ''} (null return path, used for bounces)`.trim()
    push(rp)
  }
  const spf = reliedResults(auth, 'spf')[0]
  if (spf?.evaluatedDomain) {
    fields.push({ field: 'SPF identity', address: spf.evaluatedIdentity, domain: spf.evaluatedDomain, organizationalDomain: organizationalDomainFromPsl(spf.evaluatedDomain), source: `SPF result (${spf.sourceType}${spf.authservId ? ` by ${spf.authservId}` : ''})` })
  }
  const dkimDomains = new Map<string, string>()
  for (const entry of reliedResults(auth, 'dkim')) if (entry.evaluatedDomain) dkimDomains.set(entry.evaluatedDomain, `DKIM result ${entry.result} (${entry.sourceType}${entry.authservId ? ` by ${entry.authservId}` : ''})`)
  for (const signature of auth.dkimSignatures) if (signature.domain && !dkimDomains.has(signature.domain)) dkimDomains.set(signature.domain, 'DKIM-Signature d= tag (not verified)')
  for (const [domain, source] of dkimDomains) fields.push({ field: 'DKIM signing domain', domain, organizationalDomain: organizationalDomainFromPsl(domain), source })
  const authorDomain = auth.alignment.authorDomain
  if (authorDomain) fields.push({ field: 'DMARC author domain', domain: authorDomain, organizationalDomain: auth.alignment.authorOrganizationalDomain, source: 'Domain of the single From address (RFC 9989 author domain)' })

  const issues: IdentityIssue[] = []
  const fromDomain = normaliseDomain(from?.domain)
  const fromOrg = organizationalDomainFromPsl(fromDomain)

  // Sender
  if (from?.address && message.sender?.address && message.sender.address.toLowerCase() !== from.address.toLowerCase()) {
    issues.push(issue('identity.sender-mismatch', {
      description: `Sender (${message.sender.address}) is a different mailbox from the author in From (${from.address}).`,
      significance: 'Sender identifies who actually transmitted the message. A different Sender can reveal the real sending account behind a familiar From address.',
      confidence: 'high',
      evidence: [`From: ${from.address}`, `Sender: ${message.sender.address}`],
      legitimateExplanations: [LEGITIMATE.delegation, LEGITIMATE.list],
    }))
  }

  // Reply-To
  for (const reply of message.replyTo) {
    const domain = normaliseDomain(reply.domain)
    if (!domain || !fromDomain) continue
    const replyOrg = organizationalDomainFromPsl(domain)
    if (replyOrg !== fromOrg) {
      issues.push(issue('identity.reply-to-mismatch', {
        description: `Replies will go to ${reply.address} (${domain}), not to the From domain ${fromDomain}.`,
        significance: 'If the recipient replies, the conversation moves to a mailbox that is not part of the claimed sender\'s organisation. This is a hallmark of business email compromise and payment fraud.',
        confidence: 'high',
        evidence: [`From: ${from?.address}`, `Reply-To: ${reply.address}`],
        legitimateExplanations: [LEGITIMATE.replyHandling, LEGITIMATE.service, LEGITIMATE.list],
      }))
    }
    if (isFreemailDomain(domain) && !isFreemailDomain(fromDomain) && domain !== fromDomain) {
      issues.push(issue('identity.freemail-reply-to', {
        description: `Reply-To uses the public free-mail provider ${domain} while From shows ${fromDomain}.`,
        significance: 'Anyone can open a free-mail account. Organisations rarely ask customers or colleagues to reply to a free-mail address, so this pattern is common in impersonation and invoice fraud.',
        confidence: 'medium',
        evidence: [`From domain: ${fromDomain}`, `Reply-To: ${reply.address}`, `${domain} is in MailTrace's local list of free-mail providers.`],
        legitimateExplanations: ['Small businesses and individuals sometimes use free-mail accounts alongside a website domain.'],
      }))
    }
  }

  // Return-Path
  const rpDomain = normaliseDomain(message.returnPath?.domain)
  if (rpDomain && fromDomain && organizationalDomainFromPsl(rpDomain) !== fromOrg) {
    issues.push(issue('identity.return-path-mismatch', {
      description: `The envelope sender domain (Return-Path ${rpDomain}) differs from the From domain ${fromDomain}.`,
      significance: 'SPF authenticates the envelope sender, not the visible From address. An unrelated Return-Path means SPF says nothing about the From domain unless DMARC alignment is satisfied by DKIM.',
      confidence: 'high',
      evidence: [`Return-Path: ${message.returnPath?.address}`, `From: ${from?.address}`],
      legitimateExplanations: [LEGITIMATE.service, LEGITIMATE.list, LEGITIMATE.forwarding],
    }))
  }

  // Display name containing a different address
  if (from?.displayName && from.address) {
    const embedded = EMAIL_IN_TEXT.exec(from.displayName)?.[0]
    if (embedded && embedded.toLowerCase() !== from.address.toLowerCase()) {
      issues.push(issue('identity.display-name-address', {
        description: `The display name shows "${embedded}" but the message actually comes from ${from.address}.`,
        significance: 'Many mail clients show only the display name, so an address inside it can make the message appear to come from someone else.',
        confidence: 'high',
        evidence: [`Display name: ${from.displayName}`, `Actual address: ${from.address}`],
        legitimateExplanations: ['Some systems add the original sender\'s address to the display name when sending on their behalf (for example "Jane via Service").'],
      }))
    }
  }

  // Lookalikes
  if (fromDomain) {
    const homograph = homographCheck(fromDomain)
    if (homograph.lookalikeRisk) {
      const grading = LOOKALIKE_GRADING.homograph
      issues.push(issue('identity.lookalike-domain', {
        title: 'From domain uses look-alike characters',
        description: `The From domain ${homograph.unicode} (${homograph.ascii}) ${homograph.mixedScript ? `mixes scripts (${homograph.scripts.join(', ')})` : 'is written entirely with characters that resemble Latin letters'}.`,
        significance: 'Homograph domains look identical or nearly identical to a trusted domain but are registered by someone else.',
        confidence: grading.confidence,
        severity: grading.severity,
        evidence: [`Unicode: ${homograph.unicode}`, `ASCII/Punycode: ${homograph.ascii}`, ...homograph.confusables.map(c => `${c.character} ${c.codePoint} resembles "${c.resembles}"`)],
        legitimateExplanations: [LEGITIMATE.idn],
      }))
    }
    const candidates: { domain: string; source: string }[] = []
    for (const f of fields) if (f.field !== 'From' && f.field !== 'DMARC author domain' && f.domain) candidates.push({ domain: f.domain, source: f.field })
    candidates.push(...(options.extraDomains ?? []))
    const seen = new Set<string>()
    for (const candidate of candidates) {
      const match = compareLookalike(candidate.domain, fromDomain)
      if (!match || seen.has(match.candidate)) continue
      seen.add(match.candidate)
      const grading = LOOKALIKE_GRADING[match.kind]
      issues.push(issue('identity.lookalike-domain', {
        description: `${candidate.source} domain ${match.candidate} resembles the From domain ${match.reference}. ${match.explanation}`,
        significance: 'Look-alike domains are registered to trick recipients into trusting messages or links that appear to belong to a known organisation.',
        confidence: grading.confidence,
        severity: grading.severity,
        evidence: [`From domain: ${match.reference}`, `${candidate.source}: ${match.candidate}`, `Match type: ${match.kind}`],
        legitimateExplanations: [LEGITIMATE.ownership],
      }))
    }
  }

  // Domains embedding another domain
  const subdomainChecks: [string, string | undefined][] = [['From', fromDomain], ['Reply-To', normaliseDomain(message.replyTo[0]?.domain)], ['Return-Path', rpDomain]]
  for (const [name, domain] of subdomainChecks) {
    const embedded = embeddedDomain(domain)
    if (!domain || !embedded) continue
    issues.push(issue('identity.suspicious-subdomain', {
      description: `${name} domain ${domain} contains "${embedded}" in its subdomain, but is actually registered under ${organizationalDomainFromPsl(domain)}.`,
      significance: 'Placing a trusted domain name at the start of a longer hostname makes it look as if the message belongs to that organisation.',
      confidence: 'medium',
      evidence: [`${name}: ${domain}`, `Embedded name: ${embedded}`, `Registrable domain: ${organizationalDomainFromPsl(domain)}`],
      legitimateExplanations: [LEGITIMATE.service],
    }))
  }

  return { fields, issues, authorDomain }
}
