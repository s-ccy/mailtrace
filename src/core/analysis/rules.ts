/**
 * Catalogue of deterministic finding rules. Rule IDs are stable identifiers used
 * by the findings engine, sample-email expected results and tests.
 * Severity here is the default; rules may lower or raise it only as documented.
 */
import type { FindingCategory, FindingKind, Severity } from './types'

export interface RuleDefinition {
  category: FindingCategory
  kind: FindingKind
  defaultSeverity: Severity
  title: string
}

export const RULES = {
  // Parsing / headers
  'parse.incomplete-headers': { category: 'parsing', kind: 'inconclusive', defaultSeverity: 'informational', title: 'Header set is incomplete' },
  'parse.malformed-header': { category: 'parsing', kind: 'informational', defaultSeverity: 'low', title: 'Malformed header lines detected' },
  'parse.limit-reached': { category: 'parsing', kind: 'inconclusive', defaultSeverity: 'informational', title: 'A processing limit was reached' },
  'headers.multiple-from': { category: 'headers', kind: 'suspicious-indicator', defaultSeverity: 'medium', title: 'Multiple From header fields' },
  'headers.missing-from': { category: 'headers', kind: 'inconclusive', defaultSeverity: 'low', title: 'From header field is missing' },
  'headers.missing-message-id': { category: 'headers', kind: 'informational', defaultSeverity: 'informational', title: 'Message-ID is missing' },
  'headers.missing-date': { category: 'headers', kind: 'informational', defaultSeverity: 'low', title: 'Date is missing or invalid' },
  'headers.future-date': { category: 'headers', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'Date is in the future' },
  'headers.duplicate-singleton': { category: 'headers', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'Header that should appear once appears more than once' },

  // Routing
  'routing.no-received': { category: 'routing', kind: 'inconclusive', defaultSeverity: 'informational', title: 'No Received headers' },
  'routing.unparseable-hop': { category: 'routing', kind: 'informational', defaultSeverity: 'informational', title: 'Received header could not be fully parsed' },
  'routing.timestamp-order': { category: 'routing', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'Received timestamps are out of order' },
  'routing.large-delay': { category: 'routing', kind: 'informational', defaultSeverity: 'informational', title: 'Unusually large delay between hops' },
  'routing.private-ip': { category: 'routing', kind: 'informational', defaultSeverity: 'informational', title: 'Private or reserved IP address in route' },
  'routing.hostname-mismatch': { category: 'routing', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'HELO name differs from reverse DNS' },

  // Authentication (reported)
  'auth.no-results': { category: 'authentication', kind: 'inconclusive', defaultSeverity: 'informational', title: 'No authentication results available' },
  'auth.untrusted-reporter': { category: 'authentication', kind: 'inconclusive', defaultSeverity: 'informational', title: 'Authentication results come from an unverified reporter' },
  'auth.spf-fail': { category: 'authentication', kind: 'authentication-failure', defaultSeverity: 'medium', title: 'SPF failure reported' },
  'auth.spf-softfail': { category: 'authentication', kind: 'authentication-failure', defaultSeverity: 'low', title: 'SPF softfail reported' },
  'auth.spf-error': { category: 'authentication', kind: 'inconclusive', defaultSeverity: 'low', title: 'SPF error reported (temperror/permerror)' },
  'auth.dkim-fail': { category: 'authentication', kind: 'authentication-failure', defaultSeverity: 'medium', title: 'DKIM failure reported' },
  'auth.dmarc-fail': { category: 'authentication', kind: 'authentication-failure', defaultSeverity: 'medium', title: 'DMARC failure reported' },
  'auth.alignment-failure': { category: 'authentication', kind: 'suspicious-indicator', defaultSeverity: 'medium', title: 'Authenticated domains do not align with the From domain' },
  'auth.dkim-unverified-signature': { category: 'authentication', kind: 'informational', defaultSeverity: 'informational', title: 'DKIM signature present but not independently verified' },
  'auth.arc-present': { category: 'authentication', kind: 'informational', defaultSeverity: 'informational', title: 'ARC headers present (forwarding or intermediary)' },
  'auth.verified-spf-fail': { category: 'authentication', kind: 'authentication-failure', defaultSeverity: 'medium', title: 'Independent SPF evaluation failed' },
  'auth.verified-dkim-fail': { category: 'authentication', kind: 'cryptographic-result', defaultSeverity: 'medium', title: 'Independent DKIM verification failed' },
  'auth.verified-dkim-pass': { category: 'authentication', kind: 'cryptographic-result', defaultSeverity: 'informational', title: 'DKIM signature cryptographically verified' },
  'auth.verified-dmarc-fail': { category: 'authentication', kind: 'authentication-failure', defaultSeverity: 'high', title: 'Independent DMARC evaluation failed' },
  'auth.verification-inconclusive': { category: 'authentication', kind: 'inconclusive', defaultSeverity: 'informational', title: 'Independent verification was inconclusive' },

  // Identity
  'identity.reply-to-mismatch': { category: 'identity', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'Reply-To domain differs from From domain' },
  'identity.return-path-mismatch': { category: 'identity', kind: 'informational', defaultSeverity: 'informational', title: 'Return-Path domain differs from From domain' },
  'identity.sender-mismatch': { category: 'identity', kind: 'informational', defaultSeverity: 'informational', title: 'Sender differs from From' },
  'identity.display-name-address': { category: 'identity', kind: 'suspicious-indicator', defaultSeverity: 'medium', title: 'Display name contains a different email address' },
  'identity.lookalike-domain': { category: 'identity', kind: 'potentially-malicious', defaultSeverity: 'high', title: 'Lookalike domain detected' },
  'identity.freemail-reply-to': { category: 'identity', kind: 'suspicious-indicator', defaultSeverity: 'medium', title: 'Replies are redirected to a free-mail mailbox' },
  'identity.suspicious-subdomain': { category: 'identity', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'Sender domain embeds another domain name' },

  // URLs
  'urls.anchor-mismatch': { category: 'urls', kind: 'potentially-malicious', defaultSeverity: 'high', title: 'Link text shows a different destination' },
  'urls.ip-host': { category: 'urls', kind: 'suspicious-indicator', defaultSeverity: 'medium', title: 'Link uses an IP address' },
  'urls.punycode': { category: 'urls', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'Internationalised (Punycode) hostname' },
  'urls.confusable': { category: 'urls', kind: 'potentially-malicious', defaultSeverity: 'high', title: 'Hostname contains visually confusable characters' },
  'urls.shortener': { category: 'urls', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'URL shortener hides the destination' },
  'urls.userinfo': { category: 'urls', kind: 'potentially-malicious', defaultSeverity: 'high', title: 'URL contains user information before the host' },
  'urls.unusual-port': { category: 'urls', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'URL uses an unusual port' },
  'urls.excessive-subdomains': { category: 'urls', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'Hostname has many subdomain labels' },
  'urls.misleading-hostname': { category: 'urls', kind: 'suspicious-indicator', defaultSeverity: 'medium', title: 'Hostname embeds a different domain name' },
  'urls.redirect-parameter': { category: 'urls', kind: 'suspicious-indicator', defaultSeverity: 'low', title: 'URL contains a redirect parameter' },
  'urls.encoded-characters': { category: 'urls', kind: 'informational', defaultSeverity: 'informational', title: 'URL contains encoded characters' },
  'urls.dangerous-scheme': { category: 'urls', kind: 'potentially-malicious', defaultSeverity: 'high', title: 'Link uses a script or data scheme' },
  'urls.non-web-scheme': { category: 'urls', kind: 'informational', defaultSeverity: 'informational', title: 'Link uses a non-web scheme' },
  'urls.insecure-http': { category: 'urls', kind: 'informational', defaultSeverity: 'informational', title: 'Link uses unencrypted HTTP' },

  // Attachments
  'attachments.double-extension': { category: 'attachments', kind: 'potentially-malicious', defaultSeverity: 'high', title: 'Attachment uses a double extension' },
  'attachments.executable': { category: 'attachments', kind: 'potentially-malicious', defaultSeverity: 'high', title: 'Executable or script attachment' },
  'attachments.macro-enabled': { category: 'attachments', kind: 'suspicious-indicator', defaultSeverity: 'medium', title: 'Macro-enabled Office attachment' },
  'attachments.mime-mismatch': { category: 'attachments', kind: 'suspicious-indicator', defaultSeverity: 'medium', title: 'Attachment type does not match its extension' },
  'attachments.archive': { category: 'attachments', kind: 'informational', defaultSeverity: 'low', title: 'Archive attachment (contents not inspected)' },
  'attachments.html': { category: 'attachments', kind: 'suspicious-indicator', defaultSeverity: 'medium', title: 'HTML or SVG attachment' },
} as const satisfies Record<string, RuleDefinition>

export type RuleId = keyof typeof RULES

export const RULE_IDS = Object.keys(RULES) as RuleId[]

export function isRuleId(value: string): value is RuleId {
  return Object.prototype.hasOwnProperty.call(RULES, value)
}
