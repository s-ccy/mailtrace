import type { IpInfo } from '../types'
import { parseIPv6 } from '../../../utils/ip'

export interface SpfMacroContext {
  /** <sender>: local-part@domain (postmaster@helo for a null reverse-path). */
  sender: string
  /** Current <domain> being evaluated. */
  domain: string
  ip: IpInfo
  helo?: string
}

const MACRO = /^%\{([a-zA-Z])(\d*)(r?)([.\-+,/_=]*)\}/i
const DOMAIN_LETTERS = 'slodipvh'
const EXP_LETTERS = 'crt'

/** Whether a validated domain-spec would disclose the sender's mailbox. */
export function usesMailboxMacro(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '%') continue
    const match = MACRO.exec(text.slice(i))
    if (!match) {
      i++
      continue
    }
    if (/^[ls]$/i.test(match[1])) return true
    i += match[0].length - 1
  }
  return false
}

/** Returns an error message when the macro-string is not valid RFC 7208 syntax. */
export function validateMacroString(text: string, allowExpLetters = false): string | undefined {
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char.charCodeAt(0) < 0x21 || char.charCodeAt(0) > 0x7e) return `Invalid character in "${text}".`
    if (char !== '%') continue
    const next = text[i + 1]
    if (next === '%' || next === '_' || next === '-') {
      i++
      continue
    }
    const match = MACRO.exec(text.slice(i))
    if (!match) return `Invalid macro syntax in "${text}".`
    const letter = match[1].toLowerCase()
    if (!DOMAIN_LETTERS.includes(letter) && !(allowExpLetters && EXP_LETTERS.includes(letter))) {
      return `Macro letter "${match[1]}" is not allowed here.`
    }
    if (match[2] !== '' && Number(match[2]) === 0) return `Macro "${match[0]}" keeps zero labels.`
    i += match[0].length - 1
  }
  return undefined
}

function ipMacroValue(ip: IpInfo): string {
  if (ip.version === 4) return ip.ip
  const groups = parseIPv6(ip.ip) ?? []
  return groups.flatMap(group => group.toString(16).padStart(4, '0').split('')).join('.')
}

function letterValue(letter: string, ctx: SpfMacroContext): string {
  const at = ctx.sender.lastIndexOf('@')
  switch (letter) {
    case 's': return ctx.sender
    case 'l': return at === -1 ? 'postmaster' : ctx.sender.slice(0, at) || 'postmaster'
    case 'o': return at === -1 ? ctx.sender : ctx.sender.slice(at + 1)
    case 'd': return ctx.domain
    case 'i': return ipMacroValue(ctx.ip)
    // MailTrace does not perform the validated-PTR lookup for %{p}; RFC 7208 permits "unknown".
    case 'p': return 'unknown'
    case 'v': return ctx.ip.version === 4 ? 'in-addr' : 'ip6'
    case 'h': return ctx.helo || 'unknown'
    default: return ''
  }
}

function urlEscape(value: string): string {
  return value.replace(/[^A-Za-z0-9\-._~]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`)
}

/** Expands an RFC 7208 section 7 macro-string. Assumes validateMacroString passed. */
export function expandMacroString(text: string, ctx: SpfMacroContext): string {
  let output = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char !== '%') {
      output += char
      continue
    }
    const next = text[i + 1]
    if (next === '%') { output += '%'; i++; continue }
    if (next === '_') { output += ' '; i++; continue }
    if (next === '-') { output += '%20'; i++; continue }
    const match = MACRO.exec(text.slice(i))
    if (!match) {
      output += char
      continue
    }
    const [whole, letter, digits, reverse, delimiters] = match
    const splitter = new RegExp(`[${(delimiters || '.').replace(/[-\\\]^/]/g, '\\$&')}]`)
    let parts = letterValue(letter.toLowerCase(), ctx).split(splitter)
    if (reverse) parts = parts.reverse()
    if (digits) parts = parts.slice(-Number(digits))
    const value = parts.join('.')
    output += letter === letter.toUpperCase() ? urlEscape(value) : value
    i += whole.length - 1
  }
  return output
}

/** Expands a domain-spec and shortens it from the left to at most 253 characters (RFC 7208 section 7.3). */
export function expandDomainSpec(spec: string, ctx: SpfMacroContext): string {
  let value = expandMacroString(spec, ctx).replace(/\.$/, '')
  while (value.length > 253 && value.includes('.')) value = value.slice(value.indexOf('.') + 1)
  return value
}
