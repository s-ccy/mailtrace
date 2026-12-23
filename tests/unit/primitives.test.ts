import { describe, expect, it } from 'vitest'
import { parseHeaderBlock, stripComments } from '../../src/core/email/normalisation/headers'
import { parseAddressList } from '../../src/core/email/normalisation/addresses'
import { buildMessage, parseDate } from '../../src/core/email/normalisation/message'
import { classifyIPv6, ipInCidr, parseIPv6, parseIp } from '../../src/utils/ip'
import { parseDkimSignature, parseTagList } from '../../src/core/analysis/dkim/signature'
import { isAligned, organizationalDomainFromPsl } from '../../src/core/analysis/dmarc/alignment'

const source = { kind: 'paste' as const, name: 'test', size: 0, format: 'raw-headers' as const }

describe('parseHeaderBlock', () => {
  it('unfolds continuation lines, preserves order and stops at the blank line', () => {
    const result = parseHeaderBlock('Subject: Hello\r\n  world\r\nReceived: a\r\nReceived: b\r\n\r\nBody text')
    expect(result.headers.map(h => h.key)).toEqual(['subject', 'received', 'received'])
    expect(result.headers[0].value).toBe('Hello world')
    expect(result.remainder).toContain('Body text')
  })

  it('decodes encoded words and keeps repeated fields', () => {
    const result = parseHeaderBlock('Subject: =?UTF-8?B?SGVsbG8=?=\nFrom: a@example.com\nFrom: b@example.com')
    expect(result.headers[0].decoded).toBe('Hello')
    expect(result.headers.filter(h => h.key === 'from')).toHaveLength(2)
  })

  it('records non-ASCII content as an anomaly', () => {
    const result = parseHeaderBlock('Subject: caf\u00e9')
    expect(result.headers[0].anomalies.join(' ')).toMatch(/non-ASCII/)
  })

  it('strips nested comments outside quoted strings', () => {
    expect(stripComments('a (one (two)) "b (c)"').replace(/\s+/g, ' ').trim()).toBe('a "b (c)"')
  })
})

describe('parseAddressList', () => {
  it('handles display names, quoted commas, groups and encoded words', () => {
    const list = parseAddressList('"Doe, Jane" <jane@example.com>, Team: a@example.org, b@example.net;, =?UTF-8?Q?Andr=C3=A9?= <andre@example.com>')
    expect(list.map(a => a.address)).toEqual(['jane@example.com', 'a@example.org', 'b@example.net', 'andre@example.com'])
    expect(list[0].displayName).toBe('Doe, Jane')
    expect(list[1].group).toBe('Team')
    expect(list[3].displayName).toBe('André')
  })

  it('accepts the null return path and rejects invalid addresses', () => {
    expect(parseAddressList('<>')[0]).toMatchObject({ address: '', valid: true })
    expect(parseAddressList('not an address')[0].valid).toBe(false)
  })

  it('lower-cases domains only', () => {
    expect(parseAddressList('User@Example.COM')[0]).toMatchObject({ localPart: 'User', domain: 'example.com' })
  })
})

describe('buildMessage', () => {
  it('derives normalised fields from headers', () => {
    const block = parseHeaderBlock('From: Alice <alice@example.com>\nReply-To: x@example.net\nMessage-ID: <id@example.com>\nDate: Tue, 1 Apr 2025 10:00:00 +0000 (UTC)')
    const message = buildMessage({ rawHeaders: block.rawHeaders, headers: block.headers, source })
    expect(message.from[0].domain).toBe('example.com')
    expect(message.replyTo[0].address).toBe('x@example.net')
    expect(message.messageId).toBe('<id@example.com>')
    expect(message.date?.iso).toBe('2025-04-01T10:00:00.000Z')
  })

  it('marks unparseable dates as invalid', () => {
    expect(parseDate('yesterday-ish')).toEqual({ raw: 'yesterday-ish', valid: false })
  })

  it('does not interpret decoded display-name punctuation as address syntax', () => {
    const block = parseHeaderBlock('From: =?UTF-8?Q?Doe=2C_Jane?= <jane@example.com>')
    const message = buildMessage({ rawHeaders: block.rawHeaders, headers: block.headers, source })
    expect(message.from).toHaveLength(1)
    expect(message.from[0]).toMatchObject({ displayName: 'Doe, Jane', address: 'jane@example.com', valid: true })
  })
})

describe('ip utilities', () => {
  it('classifies IPv4 special ranges', () => {
    expect(parseIp('10.1.2.3')?.classification).toBe('private')
    expect(parseIp('203.0.113.9')?.classification).toBe('documentation')
    expect(parseIp('100.64.0.1')?.classification).toBe('shared')
    expect(parseIp('8.8.8.8')?.classification).toBe('public')
    expect(parseIp('256.1.1.1')).toBeUndefined()
    expect(parseIp('01.2.3.4')).toBeUndefined()
  })

  it('parses and classifies IPv6 including mapped and documentation ranges', () => {
    expect(parseIPv6('2001:db8::1')).toEqual([0x2001, 0xdb8, 0, 0, 0, 0, 0, 1])
    expect(parseIp('[IPv6:2001:db8::1]')?.classification).toBe('documentation')
    expect(parseIp('3fff:0fff::1')?.classification).toBe('documentation')
    expect(parseIp('::ffff:192.168.1.1')?.classification).toBe('private')
    expect(parseIp('fe80::1%eth0')?.classification).toBe('link-local')
    expect(parseIp('fd00::1')?.classification).toBe('unique-local')
    expect(classifyIPv6(parseIPv6('2606:4700::1')!)).toBe('public')
    expect(parseIp('1::2::3')).toBeUndefined()
  })

  it('matches CIDR ranges', () => {
    expect(ipInCidr('192.0.2.77', '192.0.2.0', 24)).toBe(true)
    expect(ipInCidr('192.0.3.1', '192.0.2.0', 24)).toBe(false)
    expect(ipInCidr('2001:db8::5', '2001:db8::', 32)).toBe(true)
    expect(ipInCidr('2001:db8::5', '192.0.2.0', 24)).toBe(false)
  })
})

describe('DKIM signature parsing', () => {
  it('parses tags and detects problems', () => {
    expect(parseTagList('v=1; a=x; a=y').problems[0]).toMatch(/Duplicate/)
    const header = parseHeaderBlock('DKIM-Signature: v=1; a=rsa-sha1; c=relaxed/simple; d=Example.COM; s=sel;\n h=to:subject; bh=abc=; b=de f; i=@other.example; l=10').headers[0]
    const info = parseDkimSignature(header)
    expect(info).toMatchObject({ domain: 'example.com', selector: 'sel', headerCanonicalisation: 'relaxed', bodyCanonicalisation: 'simple', signature: 'def', bodyLength: 10 })
    const problems = info.problems.join(' ')
    expect(problems).toMatch(/RFC 8301/)
    expect(problems).toMatch(/From header field is not signed/)
    expect(problems).toMatch(/i= domain/)
    expect(problems).toMatch(/body length/)
  })
})

describe('DMARC alignment', () => {
  it('computes relaxed and strict alignment using the PSL approximation', () => {
    expect(organizationalDomainFromPsl('mail.northwind-bank.co.uk')).toBe('northwind-bank.co.uk')
    expect(isAligned('example.com', 'mail.example.com', 'relaxed')).toBe(true)
    expect(isAligned('example.com', 'mail.example.com', 'strict')).toBe(false)
    expect(isAligned('example.com', 'example.net', 'relaxed')).toBe(false)
    expect(isAligned(undefined, 'example.com', 'relaxed')).toBe(false)
  })
})
