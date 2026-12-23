import type { GlossaryCategory, GlossaryEntry } from '../types'

// Definitions are local content; examples use reserved domains and documentation addresses.
const definitions: [string, string, GlossaryCategory, string, string, string[]?][] = [
  ['alignment', 'Alignment', 'authentication', 'A DMARC check comparing an authenticated domain with the visible From domain.', 'A passing DKIM signature from example.com can align with From: alice@example.com.', ['dmarc', 'dkim', 'spf']],
  ['arc', 'Authenticated Received Chain', 'authentication', 'A chain of signed assertions about authentication results through intermediaries.', 'A forwarding service may add ARC information; its presence alone does not establish trust.', ['authentication-results', 'dkim']],
  ['authentication-results', 'Authentication-Results', 'authentication', 'A header in which a mail service reports authentication checks it performed.', 'Treat spf=pass as a claim until you know whether the reporting service is trusted.', ['spf', 'trust-boundary']],
  ['bec', 'Business email compromise', 'security', 'Fraud in which email impersonates or misuses a trusted business identity to persuade someone to act.', 'A forged supplier message asks finance staff to change bank details; verify such requests through a known contact.', ['phishing', 'spoofing']],
  ['dkim', 'DKIM', 'authentication', 'DomainKeys Identified Mail uses a domain signature to protect selected headers and body content.', 'A valid signature from example.com does not prove that the message is safe.', ['dmarc', 'authentication-results']],
  ['dmarc', 'DMARC', 'authentication', 'A domain-based policy and reporting system that uses aligned SPF or DKIM authentication for the visible From domain.', 'A message may pass DMARC when an authenticated DKIM domain aligns with its From domain.', ['alignment', 'spf', 'dkim']],
  ['dns', 'DNS', 'networking', 'The Domain Name System provides records associated with domain names.', 'A mail receiver may query a TXT record to find an SPF policy.', ['txt-record', 'mx-record', 'doh']],
  ['doh', 'DNS over HTTPS', 'networking', 'A way to send DNS queries to a resolver over HTTPS.', 'An optional DNS lookup sends the queried name to the chosen provider.', ['dns']],
  ['envelope-sender', 'Envelope sender', 'email', 'The sender address supplied during SMTP delivery, which can differ from the visible From address.', 'A mailing service may use bounces@example.net as the envelope sender.', ['return-path', 'spf']],
  ['header-from', 'From header', 'email', 'The message header identifying the author or authors shown by an email client.', 'From: alice@example.com is distinct from the SMTP envelope sender.', ['envelope-sender', 'dmarc']],
  ['helo', 'HELO and EHLO', 'networking', 'SMTP commands a client uses to identify itself when starting a session.', 'A receiving server may record the EHLO name in a Received header.', ['smtp', 'received-header']],
  ['homoglyph', 'Homoglyph', 'url', 'A character that looks similar to another character and can make a name harder to distinguish.', 'A domain with a visually similar character may be mistaken for another domain.', ['punycode', 'lookalike-domain']],
  ['ioc', 'Indicator of compromise', 'soc', 'An observable artefact that may be associated with an incident and needs context before action.', 'A domain in several reported messages may be an indicator worth investigating.', ['triage']],
  ['lookalike-domain', 'Lookalike domain', 'url', 'A domain that resembles another domain and may cause confusion.', 'example-login.test resembles a service name but is a separate domain.', ['typosquatting', 'homoglyph']],
  ['message-id', 'Message-ID', 'email', 'A header intended to identify a message; it is supplied by the sender and can be absent or forged.', '<notice@example.com> is an example Message-ID.', ['header-from']],
  ['mime', 'MIME', 'email', 'Multipurpose Internet Mail Extensions describes message content, encodings and attachments.', 'A multipart message can contain both plain text and HTML parts.', ['header-from']],
  ['mitre-attack', 'MITRE ATT&CK', 'soc', 'A knowledge base of adversary tactics and techniques used to organise observed behaviour.', 'A suspicious email link might support a phishing-link hypothesis when evidence justifies it.', ['phishing', 'ioc']],
  ['mta', 'Mail transfer agent', 'email', 'Software that transfers email between mail systems.', 'A receiving MTA may add a Received header.', ['smtp', 'received-header']],
  ['mx-record', 'MX record', 'networking', 'A DNS record naming a mail exchanger for a domain and its preference.', 'An MX lookup may identify mail.example.com as a mail server.', ['dns', 'smtp']],
  ['open-redirect', 'Open redirect', 'url', 'A website behaviour that redirects a visitor to a destination specified in a request without adequate restrictions.', 'A redirect parameter containing an unrelated URL merits investigation, but does not by itself prove abuse.', ['lookalike-domain']],
  ['organizational-domain', 'Organizational Domain', 'authentication', 'A domain identified for DMARC policy discovery and relaxed alignment.', 'MailTrace labels its offline public-suffix-based approximation as inferred.', ['dmarc', 'alignment']],
  ['phishing', 'Phishing', 'security', 'An attempt to persuade someone to reveal information or take an unwanted action using deceptive communication.', 'An unexpected request to sign in should be checked through a known channel.', ['bec', 'quishing']],
  ['punycode', 'Punycode', 'url', 'An encoding used within internationalised domain names to represent non-ASCII characters.', 'A label beginning xn-- is an ASCII-compatible representation, not proof of maliciousness.', ['homoglyph', 'lookalike-domain']],
  ['quishing', 'Quishing', 'security', 'Phishing that uses a QR code to direct someone to a destination or action.', 'Treat a QR code in an unexpected email as an unverified link.', ['phishing']],
  ['received-header', 'Received header', 'email', 'A delivery trace field normally added by a mail server when it accepts a message.', 'Read Received fields in reverse header order to reconstruct listed hops, subject to the trust boundary.', ['smtp', 'trust-boundary']],
  ['reply-to', 'Reply-To', 'email', 'A header suggesting the address to use when replying to a message.', 'Reply-To: support@example.net can differ from From: accounts@example.com for legitimate reasons.', ['header-from', 'spoofing']],
  ['return-path', 'Return-Path', 'email', 'A delivery header recording the SMTP reverse path, often used for delivery errors.', 'Return-Path: <bounces@example.net> can differ from the visible From address.', ['envelope-sender', 'spf']],
  ['smtp', 'SMTP', 'networking', 'Simple Mail Transfer Protocol is used to submit and transfer email between systems.', 'An MTA transfers a message to another server using SMTP.', ['mta', 'helo']],
  ['spf', 'SPF', 'authentication', 'Sender Policy Framework lets a domain publish which hosts may send for an SMTP identity.', 'An SPF pass concerns an envelope or HELO identity, not necessarily the visible From address.', ['envelope-sender', 'dmarc']],
  ['spoofing', 'Email spoofing', 'security', 'Falsely presenting a message as originating from another identity.', 'A forged From header alone does not prove who sent a message.', ['header-from', 'phishing']],
  ['tls', 'TLS', 'networking', 'Transport Layer Security protects data in transit between participating endpoints.', 'A Received header may report that a particular SMTP hop used TLS.', ['smtp', 'received-header']],
  ['triage', 'Triage', 'soc', 'The initial assessment and prioritisation of an alert or reported incident.', 'An analyst records the affected user, visible indicators and immediate risk before escalation.', ['ioc']],
  ['trust-boundary', 'Trust boundary', 'security', 'The point separating information from infrastructure you trust from information that may have been supplied by others.', 'Received headers below a trusted receiving server can include untrusted claims.', ['received-header', 'authentication-results']],
  ['txt-record', 'TXT record', 'networking', 'A DNS record containing text used by several protocols, including email authentication.', 'A domain may publish an SPF policy as a TXT record.', ['dns', 'spf']],
  ['typosquatting', 'Typosquatting', 'url', 'The use of a domain resembling another through a spelling variation or typing mistake.', 'A one-character spelling change may warrant closer inspection, but is not conclusive evidence.', ['lookalike-domain']],
]

const aliases: Record<string, string[]> = {
  arc: ['ARC'],
  bec: ['BEC'],
  ioc: ['IOC'],
  mta: ['MTA'],
}

export const GLOSSARY: GlossaryEntry[] = definitions.map(([id, term, category, plain, example, related = []]) => ({
  id,
  term,
  aliases: aliases[id] ?? [],
  category,
  plain,
  example,
  related,
  lessons: [],
  references: [],
}))

export function getGlossaryEntry(id: string): GlossaryEntry | undefined {
  return GLOSSARY.find(entry => entry.id === id)
}
