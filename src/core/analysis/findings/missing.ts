import type { EmailMessage } from '../../email/models/email'
import type { AnalysisResult, MissingCheck } from '../types'

/** Explains which checks could not be performed and why (spec: honest capability reporting). */
export function missingChecks(message: EmailMessage, result: Pick<AnalysisResult, 'authentication' | 'routing' | 'urls'>): MissingCheck[] {
  const checks: MissingCheck[] = []
  const has = (key: string) => message.headers.some(h => h.key === key)
  const verification = result.authentication.verification

  if (!message.headers.length) {
    checks.push({ check: 'Header analysis', reason: 'No header fields were extracted from the input.', impact: 'Sender identity, routing and authentication cannot be assessed.' })
  }
  if (message.warnings.some(w => w.code === 'mapi.no-transport-headers')) {
    checks.push({ check: 'Transport headers', reason: 'The Outlook item does not contain its original internet headers; some fields were rebuilt from message properties.', impact: 'Received, SPF, DKIM, DMARC and ARC information is unavailable; drafts and sent items usually lack these headers.' })
  }
  if (!has('received')) {
    checks.push({ check: 'Routing reconstruction', reason: 'There are no Received headers.', impact: 'The delivery path, sending IP address and hop delays cannot be examined.' })
  }
  if (!message.body.available) {
    checks.push({ check: 'URL and content analysis', reason: message.source.format === 'raw-headers' ? 'Only headers were supplied; there is no message body.' : 'No body content could be extracted.', impact: 'Links in the body were not analysed; only link-related headers (such as List-Unsubscribe) were checked.' })
  } else if (message.body.truncated) {
    checks.push({ check: 'Complete body analysis', reason: 'The body exceeded the configured character limit and was truncated.', impact: 'Links after the cut-off point were not analysed.' })
  }
  if (result.urls.limitReached) {
    checks.push({ check: 'All URLs', reason: `More distinct URLs were found than the configured limit (${result.urls.urls.length}).`, impact: 'Indicators in the remaining links are not reported.' })
  }
  if (!message.capabilities.attachments && message.body.available) {
    checks.push({ check: 'Attachment metadata', reason: 'The input format or parser did not provide attachment information.', impact: 'Attachment indicators could not be evaluated.' })
  }
  if (!verification) {
    checks.push({ check: 'Independent SPF, DKIM and DMARC verification', reason: 'Online verification (DNS-over-HTTPS) is opt-in and was not performed.', impact: 'Authentication results shown are reported claims and offline estimates only.' })
  }
  if (result.authentication.dkimSignatures.length && !verification?.dkim.length) {
    if (!message.capabilities.rawBody || message.rawBody === undefined) {
      checks.push({ check: 'DKIM body hash', reason: 'The original raw body bytes are not available (for example pasted headers or a converted Outlook item).', impact: 'Even with online verification, DKIM signatures covering the body cannot be fully verified.' })
    }
    if (!message.capabilities.completeHeaders) {
      checks.push({ check: 'DKIM header signature', reason: 'The complete original header block may not be available.', impact: 'DKIM verification needs every signed header exactly as received.' })
    }
  }
  if (!result.authentication.policy && !verification?.policy) {
    checks.push({ check: 'DMARC policy lookup', reason: 'The domain\'s DMARC record is published in DNS and is not available offline.', impact: 'The policy (p=, sp=, np=, adkim=, aspf=, t=) is unknown; relaxed alignment was assumed.' })
  }
  if (result.authentication.alignment.organizationalDomainMethod === 'psl-approximation') {
    checks.push({ check: 'RFC 9989 Organizational Domain (DNS tree walk)', reason: 'The tree walk requires DNS queries.', impact: 'Organizational Domains were approximated with the Public Suffix List.' })
  }
  checks.push({ check: 'Link destinations and reputation', reason: 'MailTrace never visits links or queries reputation services.', impact: 'Whether a link is currently malicious is unknown; use approved, isolated tools to investigate.' })
  checks.push({ check: 'Attachment contents', reason: 'Attachments are never opened, executed or scanned.', impact: 'Malware inside attachments cannot be detected; use approved scanning tools.' })
  return checks
}
