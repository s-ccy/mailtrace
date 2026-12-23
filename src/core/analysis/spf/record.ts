import { parseIPv4, parseIPv6 } from '../../../utils/ip'
import { validateMacroString } from './macro'

export type SpfQualifier = '+' | '-' | '~' | '?'
export type SpfMechanismName = 'all' | 'include' | 'a' | 'mx' | 'ptr' | 'ip4' | 'ip6' | 'exists'

export interface SpfMechanism {
  kind: 'mechanism'
  raw: string
  qualifier: SpfQualifier
  name: SpfMechanismName
  domainSpec?: string
  /** ip4/ip6 network address. */
  network?: string
  cidr4?: number
  cidr6?: number
}

export interface SpfModifier {
  kind: 'modifier'
  raw: string
  name: string
  value: string
}

export type SpfTerm = SpfMechanism | SpfModifier

export interface ParsedSpfRecord {
  terms: SpfTerm[]
  mechanisms: SpfMechanism[]
  redirect?: string
  exp?: string
  /** First syntax error; any syntax error makes the whole record a permerror. */
  error?: string
}

const MECHANISMS = new Set<string>(['all', 'include', 'a', 'mx', 'ptr', 'ip4', 'ip6', 'exists'])

export function isSpfRecord(text: string): boolean {
  return /^v=spf1(?: |$)/i.test(text)
}

function parseCidr(text: string | undefined, max: number): number | undefined | null {
  if (text === undefined) return undefined
  if (!/^(0|[1-9]\d{0,2})$/.test(text)) return null
  const value = Number(text)
  return value <= max ? value : null
}

function parseMechanism(term: string): SpfMechanism | string {
  const match = /^([+\-~?]?)([a-z0-9]+)(.*)$/i.exec(term)
  if (!match) return `Unrecognised term "${term}".`
  const qualifier = (match[1] || '+') as SpfQualifier
  const name = match[2].toLowerCase()
  const rest = match[3]
  if (!MECHANISMS.has(name)) return `Unknown mechanism "${match[2]}".`
  const base = { kind: 'mechanism' as const, raw: term, qualifier, name: name as SpfMechanismName }

  const checkDomainSpec = (spec: string) => {
    if (!spec) return 'Empty domain-spec.'
    return validateMacroString(spec)
  }

  switch (name) {
    case 'all':
      return rest === '' ? base : `Mechanism "all" takes no arguments ("${term}").`
    case 'include':
    case 'exists': {
      if (!rest.startsWith(':')) return `Mechanism "${name}" requires a domain ("${term}").`
      const spec = rest.slice(1)
      const problem = checkDomainSpec(spec)
      return problem ?? { ...base, domainSpec: spec }
    }
    case 'ptr': {
      if (rest === '') return base
      if (!rest.startsWith(':')) return `Invalid "ptr" syntax ("${term}").`
      const spec = rest.slice(1)
      const problem = checkDomainSpec(spec)
      return problem ?? { ...base, domainSpec: spec }
    }
    case 'a':
    case 'mx': {
      if (rest !== '' && !rest.startsWith(':') && !rest.startsWith('/')) return `Invalid "${name}" syntax ("${term}").`
      const cidr = /^(.*?)(?:\/(\d+))?(?:\/\/(\d+))?$/.exec(rest.startsWith(':') ? rest.slice(1) : rest)
      if (!cidr) return `Invalid "${name}" syntax ("${term}").`
      const cidr4 = parseCidr(cidr[2], 32)
      const cidr6 = parseCidr(cidr[3], 128)
      if (cidr4 === null || cidr6 === null) return `Invalid CIDR length in "${term}".`
      let domainSpec: string | undefined
      if (rest.startsWith(':')) {
        const problem = checkDomainSpec(cidr[1])
        if (problem) return problem
        domainSpec = cidr[1]
      } else if (cidr[1] !== '') {
        return `Invalid "${name}" syntax ("${term}").`
      }
      return { ...base, domainSpec, cidr4, cidr6 }
    }
    case 'ip4':
    case 'ip6': {
      if (!rest.startsWith(':')) return `Mechanism "${name}" requires an address ("${term}").`
      const slash = rest.indexOf('/', 1)
      const address = slash === -1 ? rest.slice(1) : rest.slice(1, slash)
      const prefixText = slash === -1 ? undefined : rest.slice(slash + 1)
      const valid = name === 'ip4' ? parseIPv4(address) !== null : parseIPv6(address) !== null && !address.includes('%')
      if (!valid) return `Invalid ${name} address in "${term}".`
      const prefix = parseCidr(prefixText, name === 'ip4' ? 32 : 128)
      if (prefix === null) return `Invalid CIDR length in "${term}".`
      return name === 'ip4' ? { ...base, network: address, cidr4: prefix } : { ...base, network: address, cidr6: prefix }
    }
    default:
      return `Unknown mechanism "${name}".`
  }
}

/** Parses an SPF record (RFC 7208 sections 4.6 and 12). Never throws. */
export function parseSpfRecord(text: string): ParsedSpfRecord {
  const result: ParsedSpfRecord = { terms: [], mechanisms: [] }
  if (!isSpfRecord(text)) return { ...result, error: 'Record does not start with "v=spf1".' }
  const tokens = text.slice(6).split(' ').filter(Boolean)
  for (const token of tokens) {
    const modifier = /^([a-z][a-z0-9_.-]*)=(.*)$/i.exec(token)
    if (modifier) {
      const name = modifier[1].toLowerCase()
      const value = modifier[2]
      const problem = validateMacroString(value, name !== 'exp' && name !== 'redirect')
      if (problem) return { ...result, error: problem }
      if (name === 'redirect' || name === 'exp') {
        if (!value) return { ...result, error: `Modifier "${name}" has an empty domain-spec.` }
        if (result[name] !== undefined) return { ...result, error: `Modifier "${name}" appears more than once.` }
        result[name] = value
      }
      result.terms.push({ kind: 'modifier', raw: token, name, value })
      continue
    }
    const mechanism = parseMechanism(token)
    if (typeof mechanism === 'string') return { ...result, error: mechanism }
    result.terms.push(mechanism)
    result.mechanisms.push(mechanism)
  }
  return result
}
