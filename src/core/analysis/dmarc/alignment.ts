import { getDomain } from 'tldts'
import type { AlignmentMode } from '../types'

export function normaliseDomain(domain: string | undefined): string | undefined {
  if (!domain) return undefined
  const value = domain.trim().toLowerCase().replace(/\.$/, '')
  return value || undefined
}

/**
 * Offline approximation of the Organizational Domain using the Public Suffix List.
 * RFC 9989 defines the Organizational Domain through a DNS Tree Walk; this
 * approximation is used only when online verification is not enabled and is
 * always labelled as such.
 */
export function organizationalDomainFromPsl(domain: string | undefined): string | undefined {
  const normalised = normaliseDomain(domain)
  if (!normalised) return undefined
  return getDomain(normalised, { allowPrivateDomains: true }) ?? undefined
}

export type OrgDomainResolver = (domain: string) => string | undefined

/**
 * DMARC identifier alignment (RFC 9989): strict requires identical domains;
 * relaxed requires the same Organizational Domain.
 */
export function isAligned(
  authorDomain: string | undefined,
  identifierDomain: string | undefined,
  mode: AlignmentMode,
  orgDomain: OrgDomainResolver = organizationalDomainFromPsl,
): boolean {
  const author = normaliseDomain(authorDomain)
  const identifier = normaliseDomain(identifierDomain)
  if (!author || !identifier) return false
  if (mode === 'strict') return author === identifier
  const a = orgDomain(author)
  const b = orgDomain(identifier)
  return a !== undefined && a === b
}

/** Extracts the domain part of an address-like identity such as smtp.mailfrom or header.i. */
export function domainOfIdentity(identity: string | undefined): string | undefined {
  if (!identity) return undefined
  const value = identity.trim().replace(/^<|>$/g, '')
  const at = value.lastIndexOf('@')
  return normaliseDomain(at === -1 ? value : value.slice(at + 1))
}
