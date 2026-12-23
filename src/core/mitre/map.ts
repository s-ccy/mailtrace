import { looksCredentialRelated } from '../analysis/urls/analyse'
import type { AnalysisResult, Confidence, Finding, MitreMapping, Severity } from '../analysis/types'
import { MITRE_CAVEAT, MITRE_TECHNIQUES } from './catalogue'
import type { MitreTechniqueId } from './catalogue'

const RANK: Record<Severity, number> = { informational: 0, low: 1, medium: 2, high: 3, critical: 4 }
const atLeast = (finding: Finding, severity: Severity) => RANK[finding.severity] >= RANK[severity]
const describe = (finding: Finding) => `${finding.id}: ${finding.title} (${finding.severity})`

function mapping(id: MitreTechniqueId, reason: string, evidence: Finding[], confidence: Confidence, extra: string[] = []): MitreMapping {
  const technique = MITRE_TECHNIQUES[id]
  return { techniqueId: technique.id, name: technique.name, url: technique.url, reason, evidence: [...evidence.map(describe), ...extra], confidence, caveat: MITRE_CAVEAT }
}

/**
 * Maps findings to ATT&CK techniques only when the evidence supports it. Authentication
 * failures alone NEVER produce a mapping (they have many benign causes).
 * - T1566.002 Spearphishing Link: a high+ URL finding, or a medium+ URL finding together with a
 *   medium+ identity finding. Confidence medium (high when a critical finding exists).
 * - T1566.001 Spearphishing Attachment: a medium+ attachment finding. Confidence medium when high+, else low.
 * - T1566 Phishing: any high+ finding in identity/urls/attachments, or medium+ findings in at least two
 *   of those categories. Confidence medium (low when only medium findings).
 * - T1583.001 Acquire Infrastructure: Domains: identity.lookalike-domain, urls.confusable or
 *   urls.misleading-hostname. Confidence low (registration by the adversary cannot be observed).
 * - T1589 Gather Victim Identity Information: a URL whose path/host suggests credential entry together with
 *   a medium+ URL finding for that URL's indicators. Confidence low.
 */
export function mapMitre(findings: Finding[], result: Pick<AnalysisResult, 'urls'>): MitreMapping[] {
  const mappings: MitreMapping[] = []
  const content = findings.filter(f => f.category === 'identity' || f.category === 'urls' || f.category === 'attachments')
  const url = findings.filter(f => f.category === 'urls')
  const identity = findings.filter(f => f.category === 'identity' && atLeast(f, 'medium'))
  const attachment = findings.filter(f => f.category === 'attachments' && atLeast(f, 'medium'))
  const critical = findings.some(f => f.severity === 'critical')

  const strongContent = content.filter(f => atLeast(f, 'high'))
  const mediumContent = content.filter(f => atLeast(f, 'medium'))
  const mediumCategories = new Set(mediumContent.map(f => f.category))
  if (strongContent.length || mediumCategories.size >= 2) {
    mappings.push(mapping('T1566', 'The message shows content or identity indicators commonly associated with phishing.', strongContent.length ? strongContent : mediumContent, strongContent.length ? 'medium' : 'low'))
  }

  const highUrl = url.filter(f => atLeast(f, 'high'))
  const mediumUrl = url.filter(f => atLeast(f, 'medium'))
  if (highUrl.length || (mediumUrl.length && identity.length)) {
    mappings.push(mapping('T1566.002', 'Links in the message show deceptive characteristics, consistent with a spearphishing link.', highUrl.length ? highUrl : [...mediumUrl, ...identity], critical ? 'high' : 'medium'))
  }

  if (attachment.length) {
    mappings.push(mapping('T1566.001', 'Attachments have characteristics commonly used to deliver malicious files.', attachment, attachment.some(f => atLeast(f, 'high')) ? 'medium' : 'low'))
  }

  const domainFindings = findings.filter(f => f.ruleId === 'identity.lookalike-domain' || f.ruleId === 'urls.confusable' || f.ruleId === 'urls.misleading-hostname')
  if (domainFindings.length) {
    mappings.push(mapping('T1583.001', 'Look-alike or deceptive domain names suggest infrastructure chosen to imitate a legitimate organisation. Whether the domain was acquired by an adversary cannot be determined from the message.', domainFindings, 'low'))
  }

  const credentialUrls = result.urls.urls.filter(u => looksCredentialRelated(u) && u.indicators.some(i => RANK[i.severity] >= RANK.medium))
  if (credentialUrls.length && mediumUrl.length) {
    mappings.push(mapping('T1589', 'Suspicious links point to pages whose addresses suggest sign-in or account verification, consistent with phishing for credentials. The page content was not inspected.', mediumUrl, 'low', credentialUrls.slice(0, 5).map(u => `URL: ${u.hostname ?? u.original}`)))
  }
  return mappings
}
