import type { ReactNode } from 'react'
import { ExternalLink as ExternalLinkIcon } from 'lucide-react'
import { isSafeHttpsUrl } from './RichText'
import { RfcLink, splitRfcReferences } from './RfcText'

/** Link to trusted, curated https resources only (references, standards). Never use for email-derived URLs. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  if (!isSafeHttpsUrl(href)) return <span>{children}</span>
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ExternalLinkIcon size={12} aria-hidden="true" style={{ marginLeft: 3 }} />
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  )
}

export function ReferenceLink({ href, title }: { href: string; title: string }) {
  const parts = splitRfcReferences(title)
  const references = parts.filter(part => part.number)
  if (references.length <= 1) return <ExternalLink href={href}>{title}</ExternalLink>
  return (
    <>
      {parts.map((part, index) => part.number ? <RfcLink key={index} number={part.number}>{part.text}</RfcLink> : part.text)}
    </>
  )
}

export function EmptyState({ icon, title, children, headingLevel = 2 }: { icon?: ReactNode; title: string; children?: ReactNode; headingLevel?: 2 | 3 }) {
  const Heading = `h${headingLevel}` as const
  return (
    <div className="empty-state">
      {icon}
      <Heading>{title}</Heading>
      {children}
    </div>
  )
}
