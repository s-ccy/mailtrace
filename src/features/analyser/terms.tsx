import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { PathId } from '../../content/types'
import { RfcText } from '../../components/RfcText'

interface TermLesson {
  terms: string[]
  path: Extract<PathId, 'foundations' | 'soc'>
  chapter: string
  section: string
}

// Only application-authored explanations are linkified; raw message evidence stays plain text.
export const TERM_LESSONS: TermLesson[] = [
  { terms: ['Received hops', 'Received hop', 'Received headers', 'Received header', 'Received field', 'Received fields', 'Received'], path: 'soc', chapter: 'soc-ch06', section: 'received-grammar' },
  { terms: ['trust boundary', 'trusted top hops'], path: 'soc', chapter: 'soc-ch08', section: 'definition' },
  { terms: ['private network address', 'private network addresses', 'private IP address', 'private or reserved IP address', 'private or reserved IP addresses', 'private address', 'private addresses'], path: 'foundations', chapter: 'foundations-ch04', section: 'private-network-addresses' },
  { terms: ['HELO/EHLO', 'EHLO/HELO', 'HELO', 'EHLO'], path: 'foundations', chapter: 'foundations-ch07', section: 'helo-ehlo' },
  { terms: ['DKIM-Signature', 'DKIM signatures', 'DKIM signature', 'canonicalisation', 'canonicalization', 'selector', 'signed headers'], path: 'soc', chapter: 'soc-ch10', section: 'signature-anatomy' },
  { terms: ['DKIM verification', 'DKIM body hashes', 'DKIM public key'], path: 'soc', chapter: 'soc-ch10', section: 'sign-and-verify' },
  { terms: ['DMARC policy', 'DMARC policy record'], path: 'soc', chapter: 'soc-ch11', section: 'policy-record' },
  { terms: ['DMARC verification', 'DMARC alignment', 'identifier alignment', 'strict alignment', 'relaxed alignment'], path: 'soc', chapter: 'soc-ch11', section: 'alignment' },
  { terms: ['Authentication-Results', 'authserv-id'], path: 'soc', chapter: 'soc-ch12', section: 'ar-structure' },
  { terms: ['Received-SPF'], path: 'soc', chapter: 'soc-ch12', section: 'received-spf' },
  { terms: ['SPF', 'Sender Policy Framework'], path: 'soc', chapter: 'soc-ch09', section: 'what-spf-authenticates' },
  { terms: ['DKIM', 'DomainKeys Identified Mail'], path: 'soc', chapter: 'soc-ch10', section: 'dkim-purpose' },
  { terms: ['DMARC', 'Domain-based Message Authentication, Reporting and Conformance'], path: 'soc', chapter: 'soc-ch11', section: 'why-dmarc' },
  { terms: ['ARC', 'Authenticated Received Chain'], path: 'soc', chapter: 'soc-ch13', section: 'arc-overview' },
  { terms: ['reverse DNS', 'rDNS', 'PTR record', 'PTR records'], path: 'foundations', chapter: 'foundations-ch05', section: 'reverse-dns' },
  { terms: ['DNS tree walk', 'organisational domain', 'organizational domain'], path: 'soc', chapter: 'soc-ch11', section: 'tree-walk' },
  { terms: ['DNS over HTTPS', 'DNS-over-HTTPS', 'DoH'], path: 'foundations', chapter: 'foundations-ch05', section: 'dns-security' },
  { terms: ['DNS resolver', 'DNS records', 'DNS record', 'DNS queries', 'DNS query', 'DNS lookups', 'DNS lookup', 'DNS'], path: 'foundations', chapter: 'foundations-ch05', section: 'resolution' },
  { terms: ['TXT records', 'TXT record', 'MX records', 'MX record'], path: 'foundations', chapter: 'foundations-ch05', section: 'record-types' },
  { terms: ['IPv4', 'IP address', 'IP addresses', 'sending IP'], path: 'foundations', chapter: 'foundations-ch04', section: 'ipv4' },
  { terms: ['IPv6'], path: 'foundations', chapter: 'foundations-ch04', section: 'ipv6' },
  { terms: ['SMTP', 'ESMTP', 'MAIL FROM', 'RCPT TO'], path: 'foundations', chapter: 'foundations-ch07', section: 'smtp-session' },
  { terms: ['TLS', 'STARTTLS'], path: 'foundations', chapter: 'foundations-ch06', section: 'tls' },
  { terms: ['Return-Path', 'envelope sender', 'envelope domain', 'envelope address'], path: 'foundations', chapter: 'foundations-ch07', section: 'envelope-vs-header' },
  { terms: ['Reply-To', 'sender identities', 'sender identity'], path: 'soc', chapter: 'soc-ch04', section: 'originator-fields' },
  { terms: ['Message-ID'], path: 'soc', chapter: 'soc-ch04', section: 'identification-threading' },
  { terms: ['MIME', 'attachments', 'attachment'], path: 'soc', chapter: 'soc-ch02', section: 'mime-structure' },
  { terms: ['EML', 'MSG', 'MBOX', 'MBX', 'PST', 'OST'], path: 'soc', chapter: 'soc-ch01', section: 'evidence-formats' },
  { terms: ['headers', 'header'], path: 'soc', chapter: 'soc-ch03', section: 'header-families' },
  { terms: ['URLs', 'URL', 'URL shortener', 'URL shorteners', 'hyperlinks', 'hyperlink'], path: 'foundations', chapter: 'foundations-ch06', section: 'http-and-urls' },
  { terms: ['punycode', 'look-alike characters', 'lookalike domain', 'look-alike domain'], path: 'soc', chapter: 'soc-ch14', section: 'lookalikes' },
  { terms: ['phishing', 'spoofing', 'impersonation'], path: 'soc', chapter: 'soc-ch14', section: 'identities' },
  { terms: ['MITRE ATT&CK'], path: 'soc', chapter: 'soc-ch04', section: 'mitre-mapping' },
]

const lookup = new Map(TERM_LESSONS.flatMap(lesson => lesson.terms.map(term => [term.toLowerCase(), lesson] as const)))
const pattern = new RegExp(
  `(?<![\\w])(?:${[...lookup.keys()].sort((a, b) => b.length - a.length).map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w])`,
  'gi',
)

export function lessonHref(lesson: TermLesson): string {
  return `/learn/${lesson.path}/${lesson.chapter}#section-${lesson.section}`
}

export function termHref(term: string): string | undefined {
  const lesson = lookup.get(term.toLowerCase())
  return lesson ? lessonHref(lesson) : undefined
}

export function TermText({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let end = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index
    const lesson = lookup.get(match[0].toLowerCase())
    if (!lesson) continue
    const tokenStart = text.slice(0, index).search(/\S+$/)
    const tokenEnd = text.slice(index).search(/\s/)
    const token = text.slice(tokenStart < 0 ? index : tokenStart, tokenEnd < 0 ? text.length : index + tokenEnd)
    if (token.includes('@') || token.includes('://') || /[a-z0-9-]+\.[a-z]{2,}/i.test(token)) continue
    if (index > end) parts.push(<Fragment key={`text-${end}`}><RfcText text={text.slice(end, index)} /></Fragment>)
    parts.push(<Link key={`term-${index}`} to={lessonHref(lesson)}>{match[0]}</Link>)
    end = index + match[0].length
  }
  if (end < text.length) parts.push(<Fragment key={`text-${end}`}><RfcText text={text.slice(end)} /></Fragment>)
  return <>{parts}</>
}
