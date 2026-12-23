import { hostToAscii } from '../../utils/idn'
import { parseIPv4, parseIPv6 } from '../../utils/ip'

const LABEL = /^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/

/**
 * Returns the ASCII, lower-case, dot-free-terminated form of a DNS name, or
 * undefined when the name is not a syntactically valid hostname-like DNS name.
 */
export function normaliseQueryName(name: string): string | undefined {
  const trimmed = name.trim().replace(/\.$/, '')
  if (!trimmed || trimmed.length > 253) return undefined
  const ascii = hostToAscii(trimmed)
  if (ascii.length > 253) return undefined
  const labels = ascii.split('.')
  if (labels.some(label => !LABEL.test(label))) return undefined
  return ascii
}

/** Builds the in-addr.arpa / ip6.arpa name for a PTR lookup. */
export function reverseName(ip: string): string | undefined {
  const v4 = parseIPv4(ip)
  if (v4) return `${[...v4].reverse().join('.')}.in-addr.arpa`
  const v6 = parseIPv6(ip)
  if (!v6) return undefined
  const nibbles = v6.flatMap(group => group.toString(16).padStart(4, '0').split(''))
  return `${nibbles.reverse().join('.')}.ip6.arpa`
}
