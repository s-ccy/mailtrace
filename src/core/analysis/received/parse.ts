import type { DateValue } from '../../email/models/email'
import { parseDate } from '../../email/normalisation/message'
import type { IpInfo } from '../types'
import { parseIp } from '../../../utils/ip'

/**
 * Tolerant parser for Received header fields (RFC 5321 section 4.4 "Time-stamp-line").
 * Real-world servers deviate widely from the grammar, so the parser extracts what it
 * can and records what it could not interpret instead of failing.
 *
 * Supported conventions (non-exhaustive):
 * - Postfix/sendmail: `from HELO (rDNS [ip]) by host (Postfix) with ESMTPS id X for <rcpt>; date`
 *   (the first name is the HELO/EHLO argument, the comment holds reverse DNS and IP; `unknown` means no rDNS).
 * - Exim: `from rDNS ([ip] helo=HELO) by host with esmtps (TLS1.3) tls CIPHER (Exim 4.x) (envelope-from <x>) id X; date`
 * - qmail: `from rDNS (HELO name) (ip) by host with SMTP; date`
 * - Microsoft Exchange: `from A (2001:db8::1) by B (2001:db8::2) with Microsoft SMTP Server (version=TLS1_2, cipher=...) id 15.x via Frontend Transport; date`
 * - Header lines without a `from` clause, e.g. `by 2001:db8::5 with SMTP id X; date`.
 */
export interface ParsedReceived {
  value: string
  fromHost?: string
  helo?: string
  reverseDns?: string
  fromIp?: IpInfo
  byHost?: string
  byIp?: IpInfo
  via?: string
  protocol?: string
  tls?: string
  id?: string
  for?: string
  envelopeFrom?: string
  authenticated?: string
  /** Software banners found in comments, such as `Postfix` or `Exim 4.96`. */
  software: string[]
  timestamp?: DateValue
  clauses: string[]
  comments: string[]
  notes: string[]
}

type Token = { type: 'word'; text: string } | { type: 'comment'; text: string }

const CLAUSE_KEYWORDS = new Set(['from', 'by', 'via', 'with', 'id', 'for'])

const KNOWN_PROTOCOLS = /^(?:e?smtp|esmtpa|esmtps|esmtpsa|utf8smtp|utf8smtpa|utf8smtps|utf8smtpsa|utf8esmtp|utf8esmtpa|utf8esmtps|utf8esmtpsa|lmtp|lmtpa|lmtps|lmtpsa|utf8lmtp|utf8lmtpa|utf8lmtps|utf8lmtpsa|asmtp|http|https|mapi|imap|local|uucp)$/i

/** Splits the value at the last top-level semicolon (the date-time follows it). */
function splitDate(value: string): { clauses: string; date?: string } {
  let depth = 0
  let last = -1
  for (let i = 0; i < value.length; i++) {
    const char = value[i]
    if (char === '\\') {
      i++
      continue
    }
    if (char === '(') depth++
    else if (char === ')' && depth > 0) depth--
    else if (char === ';' && depth === 0) last = i
  }
  if (last === -1) return { clauses: value }
  return { clauses: value.slice(0, last), date: value.slice(last + 1).trim() }
}

function tokenise(text: string): Token[] {
  const tokens: Token[] = []
  let word = ''
  let comment = ''
  let depth = 0
  const pushWord = () => {
    if (word) tokens.push({ type: 'word', text: word })
    word = ''
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '\\' && depth > 0) {
      comment += text[i + 1] ?? ''
      i++
      continue
    }
    if (char === '(') {
      if (depth === 0) pushWord()
      else comment += char
      depth++
      continue
    }
    if (char === ')' && depth > 0) {
      depth--
      if (depth === 0) {
        tokens.push({ type: 'comment', text: comment.trim().replace(/\s+/g, ' ') })
        comment = ''
      } else {
        comment += char
      }
      continue
    }
    if (depth > 0) {
      comment += char
      continue
    }
    if (/\s/.test(char)) pushWord()
    else word += char
  }
  pushWord()
  if (depth > 0 && comment.trim()) tokens.push({ type: 'comment', text: comment.trim().replace(/\s+/g, ' ') })
  return tokens
}

const stripAngles = (text: string) => text.replace(/^<|>$/g, '').replace(/[;,]$/, '')

function ipFrom(text: string): IpInfo | undefined {
  const cleaned = text.replace(/^\[|\]$/g, '').replace(/^\[?(.*?)\]?(?::\d+)?$/, '$1')
  return parseIp(text) ?? parseIp(cleaned)
}

const BRACKET_IP = /\[((?:IPv6:)?[0-9A-Fa-f:.]+)\](?::\d+)?/
const TLS_HINT = /\b(?:TLS|SSL)|cipher[=\s]/i

export function parseReceived(value: string): ParsedReceived {
  const { clauses: clauseText, date } = splitDate(value)
  const result: ParsedReceived = { value, software: [], clauses: [], comments: [], notes: [] }
  if (date !== undefined) result.timestamp = parseDate(date)

  const tokens = tokenise(clauseText)
  const groups: { keyword: string; tokens: Token[] }[] = []
  const leading: Token[] = []
  for (const token of tokens) {
    if (token.type === 'word' && CLAUSE_KEYWORDS.has(token.text.toLowerCase())) {
      groups.push({ keyword: token.text.toLowerCase(), tokens: [] })
    } else if (groups.length) {
      groups[groups.length - 1].tokens.push(token)
    } else {
      leading.push(token)
    }
  }

  const tlsParts: string[] = []
  const allComments = tokens.filter((t): t is Extract<Token, { type: 'comment' }> => t.type === 'comment').map(t => t.text)
  result.comments = allComments
  for (const comment of allComments) {
    if (TLS_HINT.test(comment)) tlsParts.push(comment.replace(/^using\s+/i, ''))
    const envelope = /envelope-from\s+<?([^\s>]*)>?/i.exec(comment)
    if (envelope) result.envelopeFrom = envelope[1]
    if (/authenticated|auth=|smtp-auth/i.test(comment) && !result.authenticated) result.authenticated = comment
    if (/may be forged/i.test(comment)) result.notes.push('The receiving server noted that the reverse DNS "may be forged".')
  }
  if (leading.some(t => t.type === 'word')) result.notes.push('Text before the first recognised clause was ignored.')

  for (const group of groups) {
    const words = group.tokens.filter(t => t.type === 'word').map(t => t.text)
    const comments = group.tokens.filter(t => t.type === 'comment').map(t => t.text)
    if (!result.clauses.includes(group.keyword)) result.clauses.push(group.keyword)
    switch (group.keyword) {
      case 'from':
        if (result.fromHost === undefined) parseFromClause(result, words, comments)
        break
      case 'by':
        if (result.byHost === undefined) parseByClause(result, words, comments)
        break
      case 'with':
        if (result.protocol === undefined) parseWithClause(result, words, tlsParts)
        break
      case 'id':
        if (words[0] && result.id === undefined) result.id = stripAngles(words[0])
        break
      case 'for':
        if (words.length && result.for === undefined) result.for = stripAngles(words.join(' '))
        break
      case 'via':
        if (words.length && result.via === undefined) result.via = words.join(' ')
        break
    }
  }

  if (tlsParts.length) result.tls = [...new Set(tlsParts)].join('; ')
  else if (result.protocol && /^(?:utf8)?(?:e?smtps|esmtpsa|lmtps|lmtpsa|smtps)/i.test(result.protocol)) {
    result.tls = `TLS indicated by the protocol keyword ${result.protocol.toUpperCase()} (version and cipher not recorded).`
  }
  return result
}

function parseFromClause(result: ParsedReceived, words: string[], comments: string[]): void {
  const host = words[0]
  result.fromHost = host
  let explicitHelo: string | undefined
  let commentName: string | undefined
  for (const comment of comments) {
    const named = /^([A-Za-z0-9._-]+)\s+\[((?:IPv6:)?[0-9A-Fa-f:.]+)\]/.exec(comment)
    if (named) {
      commentName = named[1]
      result.fromIp ??= ipFrom(named[2])
    } else {
      const bracket = BRACKET_IP.exec(comment)
      if (bracket) result.fromIp ??= ipFrom(bracket[1])
      else {
        const bare = /^([0-9A-Fa-f:.]+)$/.exec(comment.trim())
        if (bare) result.fromIp ??= parseIp(bare[1])
      }
    }
    const helo = /\b(?:helo|ehlo)[=\s]+([^\s)]+)/i.exec(comment)
    if (helo) explicitHelo = helo[1].replace(/[;,]$/, '')
  }
  if (host) {
    const hostIp = ipFrom(host)
    if (hostIp) result.fromIp ??= hostIp
  }
  if (explicitHelo) {
    // Exim/qmail style: the clause name is the reverse-DNS name, HELO is in the comment.
    result.helo = explicitHelo
    if (host && host.toLowerCase() !== 'unknown' && !ipFrom(host)) result.reverseDns = host
  } else {
    // Postfix/sendmail style: the clause name is the HELO/EHLO argument.
    if (host && host.toLowerCase() !== 'unknown') result.helo = host
    if (commentName && commentName.toLowerCase() !== 'unknown') result.reverseDns = commentName
  }
}

function parseByClause(result: ParsedReceived, words: string[], comments: string[]): void {
  const host = words[0]
  if (host) {
    result.byHost = host
    const hostIp = ipFrom(host)
    if (hostIp) result.byIp = hostIp
  }
  for (const comment of comments) {
    const bracket = BRACKET_IP.exec(comment)
    const bare = /^([0-9A-Fa-f:.]+)$/.exec(comment.trim())
    const ip = bracket ? ipFrom(bracket[1]) : bare ? parseIp(bare[1]) : undefined
    if (ip) result.byIp ??= ip
    else if (!TLS_HINT.test(comment) && /^[A-Za-z][\w .\-/]{1,60}$/.test(comment)) result.software.push(comment)
  }
}

function parseWithClause(result: ParsedReceived, words: string[], tlsParts: string[]): void {
  if (!words.length) return
  if (KNOWN_PROTOCOLS.test(words[0])) {
    result.protocol = words[0].toUpperCase()
    const rest = words.slice(1)
    const tlsIndex = rest.findIndex(word => word.toLowerCase() === 'tls')
    if (tlsIndex !== -1 && rest[tlsIndex + 1]) tlsParts.push(`cipher ${rest[tlsIndex + 1]}`)
  } else {
    result.protocol = words.join(' ')
  }
}

/** Short single-line summary of a parsed Received header, e.g. for the header inspector. */
export function summariseReceived(parsed: ParsedReceived): string {
  const parts: string[] = []
  if (parsed.fromHost || parsed.fromIp) parts.push(`from ${parsed.fromHost ?? ''}${parsed.fromIp ? ` [${parsed.fromIp.ip}]` : ''}`.replace('from  [', 'from ['))
  if (parsed.byHost) parts.push(`by ${parsed.byHost}`)
  if (parsed.protocol) parts.push(`with ${parsed.protocol}`)
  if (parsed.timestamp) parts.push(`at ${parsed.timestamp.iso ?? `${parsed.timestamp.raw} (unparseable)`}`)
  return parts.join(' ') || 'No recognised clauses'
}
