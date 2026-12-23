import type { IpClassification, IpInfo } from '../core/analysis/types'

export function parseIPv4(text: string): number[] | null {
  const parts = text.split('.')
  if (parts.length !== 4) return null
  const octets: number[] = []
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || (part.length > 1 && part.startsWith('0'))) return null
    const value = Number(part)
    if (value > 255) return null
    octets.push(value)
  }
  return octets
}

const HEX_GROUP = /^[0-9a-f]{1,4}$/i

/** Parses an IPv6 address (optionally with an embedded IPv4 tail) into eight 16-bit groups. */
export function parseIPv6(text: string): number[] | null {
  let input = text.replace(/^\[|\]$/g, '').replace(/^ipv6:/i, '')
  const zone = input.indexOf('%')
  if (zone !== -1) input = input.slice(0, zone)
  if (!/^[0-9a-f:.]+$/i.test(input) || !input.includes(':')) return null

  let tail: number[] = []
  const lastColon = input.lastIndexOf(':')
  const last = input.slice(lastColon + 1)
  if (last.includes('.')) {
    const v4 = parseIPv4(last)
    if (!v4) return null
    tail = [(v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]]
    // Keep a trailing "::" intact; otherwise drop the separating colon.
    input = input.endsWith(`::${last}`) ? input.slice(0, lastColon + 1) : input.slice(0, lastColon)
  }

  const halves = input.split('::')
  if (halves.length > 2) return null
  const groups = (part: string) => (part === '' ? [] : part.split(':'))
  const head = groups(halves[0])
  const rest = halves.length === 2 ? groups(halves[1]) : []
  if ([...head, ...rest].some(group => !HEX_GROUP.test(group))) return null
  const target = 8 - tail.length
  let result: number[]
  if (halves.length === 2) {
    const missing = target - head.length - rest.length
    if (missing < 1) return null
    result = [...head.map(g => parseInt(g, 16)), ...Array<number>(missing).fill(0), ...rest.map(g => parseInt(g, 16))]
  } else {
    if (head.length !== target) return null
    result = head.map(g => parseInt(g, 16))
  }
  return [...result, ...tail]
}

function toUint32(octets: number[]): number {
  return ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0
}

function inV4(octets: number[], base: number[], prefix: number): boolean {
  if (prefix === 0) return true
  const mask = prefix === 32 ? 0xffffffff : (~((1 << (32 - prefix)) - 1)) >>> 0
  return ((toUint32(octets) & mask) >>> 0) === ((toUint32(base) & mask) >>> 0)
}

const V4_RANGES: ReadonlyArray<readonly [number[], number, IpClassification]> = [
  [[0, 0, 0, 0], 32, 'unspecified'],
  [[0, 0, 0, 0], 8, 'reserved'],
  [[10, 0, 0, 0], 8, 'private'],
  [[100, 64, 0, 0], 10, 'shared'],
  [[127, 0, 0, 0], 8, 'loopback'],
  [[169, 254, 0, 0], 16, 'link-local'],
  [[172, 16, 0, 0], 12, 'private'],
  [[192, 0, 2, 0], 24, 'documentation'],
  [[192, 0, 0, 0], 24, 'reserved'],
  [[192, 88, 99, 0], 24, 'reserved'],
  [[192, 168, 0, 0], 16, 'private'],
  [[198, 18, 0, 0], 15, 'reserved'],
  [[198, 51, 100, 0], 24, 'documentation'],
  [[203, 0, 113, 0], 24, 'documentation'],
  [[224, 0, 0, 0], 4, 'multicast'],
  [[255, 255, 255, 255], 32, 'reserved'],
  [[240, 0, 0, 0], 4, 'reserved'],
]

export function classifyIPv4(octets: number[]): IpClassification {
  for (const [base, prefix, classification] of V4_RANGES) {
    if (inV4(octets, base, prefix)) return classification
  }
  return 'public'
}

export function classifyIPv6(groups: number[]): IpClassification {
  if (groups.every(g => g === 0)) return 'unspecified'
  if (groups.slice(0, 7).every(g => g === 0) && groups[7] === 1) return 'loopback'
  if (groups.slice(0, 5).every(g => g === 0) && groups[5] === 0xffff) {
    return classifyIPv4([groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff])
  }
  const first = groups[0]
  if ((first & 0xfe00) === 0xfc00) return 'unique-local'
  if ((first & 0xffc0) === 0xfe80) return 'link-local'
  if ((first & 0xff00) === 0xff00) return 'multicast'
  if (first === 0x2001 && groups[1] === 0x0db8) return 'documentation'
  if (first === 0x3fff && (groups[1] & 0xf000) === 0) return 'documentation' // 3fff::/20 (RFC 9637)
  if (first === 0x0064 && groups[1] === 0xff9b) return 'reserved'
  if (first === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return 'reserved'
  if (first === 0x2001 && groups[1] < 0x0200) return 'reserved'
  if ((first & 0xe000) === 0x2000) return 'public'
  return 'reserved'
}

/** Parses and classifies an IPv4 or IPv6 literal; returns undefined when the text is not an IP. */
export function parseIp(text: string): IpInfo | undefined {
  const trimmed = text.trim().replace(/^\[|\]$/g, '').replace(/^ipv6:/i, '')
  const v4 = parseIPv4(trimmed)
  if (v4) return { ip: v4.join('.'), version: 4, classification: classifyIPv4(v4) }
  const v6 = parseIPv6(trimmed)
  if (v6) return { ip: trimmed.toLowerCase(), version: 6, classification: classifyIPv6(v6) }
  return undefined
}

/** True when the IP is outside the public unicast space (private, documentation, loopback, etc.). */
export function isNonPublic(info: IpInfo | undefined): boolean {
  return info !== undefined && info.classification !== 'public'
}

/** Returns the IPv4 octets or IPv6 groups as bits for CIDR matching (used by SPF). */
export function ipToBits(info: IpInfo): number[] {
  if (info.version === 4) {
    const octets = parseIPv4(info.ip) ?? [0, 0, 0, 0]
    return octets.flatMap(octet => Array.from({ length: 8 }, (_, i) => (octet >> (7 - i)) & 1))
  }
  const groups = parseIPv6(info.ip) ?? Array<number>(8).fill(0)
  return groups.flatMap(group => Array.from({ length: 16 }, (_, i) => (group >> (15 - i)) & 1))
}

/** CIDR containment check for SPF ip4:/ip6:/a/mx mechanisms. */
export function ipInCidr(ip: string, network: string, prefix: number): boolean {
  const a = parseIp(ip)
  const b = parseIp(network)
  if (!a || !b || a.version !== b.version) return false
  const bitsA = ipToBits(a)
  const bitsB = ipToBits(b)
  const length = Math.min(prefix, bitsA.length)
  for (let i = 0; i < length; i++) if (bitsA[i] !== bitsB[i]) return false
  return true
}

export const IP_CLASS_DESCRIPTIONS: Record<IpClassification, string> = {
  public: 'Publicly routable address.',
  private: 'Private network address (RFC 1918); not reachable from the internet.',
  loopback: 'Loopback address; refers to the same machine.',
  'link-local': 'Link-local address; valid only on a single network segment.',
  shared: 'Carrier-grade NAT shared address space (RFC 6598).',
  documentation: 'Documentation/example range reserved for examples; should not appear in real traffic.',
  multicast: 'Multicast address.',
  reserved: 'Reserved or special-purpose address.',
  unspecified: 'Unspecified address.',
  'unique-local': 'IPv6 unique local address (private use, RFC 4193).',
  invalid: 'Not a valid IP address.',
}
