// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { checkHost, type SpfCheckInput } from '../../../src/core/analysis/spf/evaluate'
import { expandDomainSpec, validateMacroString } from '../../../src/core/analysis/spf/macro'
import { parseSpfRecord } from '../../../src/core/analysis/spf/record'
import { deriveSpfInputs, parseReceivedSpf } from '../../../src/core/analysis/spf/inputs'
import { createMockResolver, type MockDnsRecords } from '../../../src/core/dns/mock'
import { createRunResolver } from '../../../src/core/dns/cache'
import { parseIp } from '../../../src/utils/ip'
import { analysisFor, hop, messageFromRaw } from './helpers'

function check(records: MockDnsRecords, input: Partial<SpfCheckInput> = {}) {
  const run = createRunResolver(createMockResolver(records))
  return checkHost({ ip: '192.0.2.10', domain: 'example.com', sender: 'user@example.com', helo: 'mail.example.com', ...input }, run.query)
}

describe('parseSpfRecord', () => {
  it('parses qualifiers, mechanisms and modifiers', () => {
    const record = parseSpfRecord('v=spf1 +a mx/24 -ip4:192.0.2.0/24 ~include:_spf.example.net ?all redirect=example.org exp=explain.example.com')
    expect(record.error).toBeUndefined()
    expect(record.mechanisms.map(m => `${m.qualifier}${m.name}`)).toEqual(['+a', '+mx', '-ip4', '~include', '?all'])
    expect(record.redirect).toBe('example.org')
    expect(record.exp).toBe('explain.example.com')
  })

  it('reports syntax errors', () => {
    expect(parseSpfRecord('v=spf1 ip4:not-an-ip -all').error).toBeTruthy()
    expect(parseSpfRecord('v=spf1 foo -all').error).toBeTruthy()
    expect(parseSpfRecord('v=spf1 redirect=a.example redirect=b.example').error).toBeTruthy()
  })
})

describe('SPF macros', () => {
  const ctx = { sender: 'strong-bad@email.example.com', domain: 'email.example.com', ip: parseIp('192.0.2.3')!, helo: 'mx.example.org' }
  it('expands the RFC 7208 section 7.4 examples', () => {
    expect(expandDomainSpec('%{s}', ctx)).toBe('strong-bad@email.example.com')
    expect(expandDomainSpec('%{o}', ctx)).toBe('email.example.com')
    expect(expandDomainSpec('%{d}', ctx)).toBe('email.example.com')
    expect(expandDomainSpec('%{d4}', ctx)).toBe('email.example.com')
    expect(expandDomainSpec('%{d3}', ctx)).toBe('email.example.com')
    expect(expandDomainSpec('%{d2}', ctx)).toBe('example.com')
    expect(expandDomainSpec('%{d1}', ctx)).toBe('com')
    expect(expandDomainSpec('%{dr}', ctx)).toBe('com.example.email')
    expect(expandDomainSpec('%{d2r}', ctx)).toBe('example.email')
    expect(expandDomainSpec('%{l}', ctx)).toBe('strong-bad')
    expect(expandDomainSpec('%{l-}', ctx)).toBe('strong.bad')
    expect(expandDomainSpec('%{lr}', ctx)).toBe('strong-bad')
    expect(expandDomainSpec('%{lr-}', ctx)).toBe('bad.strong')
    expect(expandDomainSpec('%{l1r-}', ctx)).toBe('strong')
    expect(expandDomainSpec('%{ir}.%{v}._spf.%{d2}', ctx)).toBe('3.2.0.192.in-addr._spf.example.com')
    expect(expandDomainSpec('%{lr-}.lp._spf.%{d2}', ctx)).toBe('bad.strong.lp._spf.example.com')
  })

  it('expands IPv6 addresses as dot-separated nibbles', () => {
    expect(expandDomainSpec('%{ir}.%{v}._spf.%{d2}', { ...ctx, ip: parseIp('2001:db8::cb01')! }))
      .toBe('1.0.b.c.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6._spf.example.com')
  })

  it('rejects invalid macro syntax', () => {
    expect(validateMacroString('%{x}')).toBeTruthy()
    expect(validateMacroString('100%')).toBeTruthy()
    expect(validateMacroString('%{d2}.%%.%_.%-')).toBeUndefined()
  })
})

describe('checkHost', () => {
  it('matches ip4 and ip6 ranges and applies qualifiers', async () => {
    const records = { 'example.com': { TXT: ['v=spf1 ip4:192.0.2.0/24 ip6:2001:db8::/32 ~all'] } }
    expect((await check(records)).result).toBe('pass')
    expect((await check(records, { ip: '2001:db8:1::5' })).result).toBe('pass')
    expect((await check(records, { ip: '198.51.100.7' })).result).toBe('softfail')
    expect((await check(records, { ip: '::ffff:192.0.2.9' })).result).toBe('pass')
  })

  it('follows include chains and a, mx mechanisms', async () => {
    const records: MockDnsRecords = {
      'example.com': { TXT: ['v=spf1 include:_spf.example.net -all'] },
      '_spf.example.net': { TXT: ['v=spf1 a:relay.example.net mx include:_spf2.example.org -all'] },
      'relay.example.net': { A: ['198.51.100.1'] },
      '_spf.example.net.mx': {},
      '_spf2.example.org': { TXT: ['v=spf1 ip4:203.0.113.0/24 -all'] },
    }
    expect((await check(records, { ip: '198.51.100.1' })).result).toBe('pass')
    const viaNested = await check(records, { ip: '203.0.113.50' })
    expect(viaNested.result).toBe('pass')
    expect(viaNested.trace.some(step => step.depth === 2)).toBe(true)
    // An include that does not match (fail inside) falls through to -all.
    expect((await check(records, { ip: '192.0.2.200' })).result).toBe('fail')
  })

  it('treats include of a domain without SPF as permerror', async () => {
    const records = { 'example.com': { TXT: ['v=spf1 include:nospf.example.net -all'] }, 'nospf.example.net': { TXT: ['hello'] } }
    expect((await check(records)).result).toBe('permerror')
  })

  it('enforces the 10 DNS lookup limit', async () => {
    const records: MockDnsRecords = { 'example.com': { TXT: [`v=spf1 ${Array.from({ length: 11 }, (_, i) => `a:h${i}.example.net`).join(' ')} -all`] } }
    for (let i = 0; i < 11; i++) records[`h${i}.example.net`] = { A: ['198.51.100.200'] }
    const result = await check(records)
    expect(result.result).toBe('permerror')
    expect(result.explanation).toMatch(/10/)
    records['example.com'] = { TXT: [`v=spf1 ${Array.from({ length: 10 }, (_, i) => `a:h${i}.example.net`).join(' ')} -all`] }
    expect((await check(records)).result).toBe('fail')
  })

  it('enforces the void lookup limit', async () => {
    const records = { 'example.com': { TXT: ['v=spf1 a:v1.example.net a:v2.example.net a:v3.example.net -all'] } }
    const result = await check(records)
    expect(result.result).toBe('permerror')
    expect(result.voidLookups).toBe(3)
    const twoVoid = { 'example.com': { TXT: ['v=spf1 a:v1.example.net a:v2.example.net -all'] } }
    expect((await check(twoVoid)).result).toBe('fail')
  })

  it('follows redirect and errors when the target has no record', async () => {
    const records = {
      'example.com': { TXT: ['v=spf1 redirect=_spf.example.org'] },
      '_spf.example.org': { TXT: ['v=spf1 ip4:192.0.2.0/24 -all'] },
    }
    expect((await check(records)).result).toBe('pass')
    expect((await check(records, { ip: '198.51.100.1' })).result).toBe('fail')
    expect((await check({ 'example.com': { TXT: ['v=spf1 redirect=missing.example.org'] } })).result).toBe('permerror')
    // redirect is ignored when an all mechanism is present.
    expect((await check({ ...records, 'example.com': { TXT: ['v=spf1 ?all redirect=_spf.example.org'] } })).result).toBe('neutral')
  })

  it('evaluates exists with macros', async () => {
    const records = {
      'example.com': { TXT: ['v=spf1 exists:%{ir}.%{l}._spf.%{d} -all'] },
      '10.2.0.192.user._spf.example.com': { A: ['127.0.0.2'] },
    }
    expect((await check(records)).result).toBe('pass')
    expect((await check(records, { sender: 'other@example.com' })).result).toBe('fail')
  })

  it('returns none, permerror and temperror where required', async () => {
    expect((await check({})).result).toBe('none')
    expect((await check({ 'example.com': { TXT: ['v=spf1a -all', 'other'] } })).result).toBe('none')
    expect((await check({ 'example.com': { TXT: ['v=spf1 -all', 'v=spf1 +all'] } })).result).toBe('permerror')
    expect((await check({ 'example.com': { TXT: ['v=spf1 ip4:300.1.1.1 -all'] } })).result).toBe('permerror')
    expect((await check({ 'example.com': { status: 'SERVFAIL' } })).result).toBe('temperror')
    expect((await check({ 'example.com': { TXT: ['v=spf1 a:broken.example.net -all'] }, 'broken.example.net': { status: 'SERVFAIL' } })).result).toBe('temperror')
    expect((await check({ 'example.com': { TXT: ['v=spf1'] } })).result).toBe('neutral')
  })

  it('limits mx to 10 names', async () => {
    const mx = Array.from({ length: 11 }, (_, i) => `10 mx${i}.example.com`)
    expect((await check({ 'example.com': { TXT: ['v=spf1 mx -all'], MX: mx } })).result).toBe('permerror')
  })
})

describe('deriveSpfInputs', () => {
  it('uses the trusted entry hop and the Return-Path', () => {
    const message = messageFromRaw('Return-Path: <bounce@example.com>\r\nFrom: a@example.com\r\n\r\n')
    const hops = [
      hop({ hopNumber: 1, ip: '192.0.2.25', helo: 'mail.example.com', byHost: 'mx.example.net', trust: 'trusted' }),
      hop({ hopNumber: 2, ip: '10.0.0.5', byHost: 'store.example.net', trust: 'trusted' }),
    ]
    const inputs = deriveSpfInputs(message, analysisFor(hops))
    expect(inputs).toMatchObject({ ip: '192.0.2.25', mailFrom: 'bounce@example.com', helo: 'mail.example.com', confidence: 'medium', nullSender: false })
    expect(inputs.derivation).toMatch(/trust boundary/)
  })

  it('uses postmaster@helo for a null reverse-path', () => {
    const message = messageFromRaw('Return-Path: <>\r\nFrom: a@example.com\r\n\r\n')
    const inputs = deriveSpfInputs(message, analysisFor([hop({ ip: '192.0.2.25', helo: 'mail.example.com' })]))
    expect(inputs).toMatchObject({ mailFrom: 'postmaster@mail.example.com', nullSender: true, confidence: 'low' })
  })

  it('prefers the hop matching the authserv-id, then Received-SPF', () => {
    const message = messageFromRaw('Received-SPF: pass (example) client-ip=198.51.100.9; envelope-from="x@example.org"; helo=h.example.org;\r\nFrom: a@example.com\r\n\r\n')
    const hops = [hop({ hopNumber: 1, ip: '203.0.113.5', byHost: 'mx.example.net' }), hop({ hopNumber: 2, ip: '10.0.0.1', byHost: 'internal.example.net' })]
    const matched = deriveSpfInputs(message, analysisFor(hops, [{ protocol: 'spf', authservId: 'mx.example.net' }]))
    expect(matched.ip).toBe('203.0.113.5')
    expect(matched.mailFrom).toBe('x@example.org')
    const fallback = deriveSpfInputs(message, analysisFor(hops))
    expect(fallback.ip).toBe('198.51.100.9')
  })

  it('parses Received-SPF fields', () => {
    expect(parseReceivedSpf('pass client-ip=192.0.2.1; envelope-from=<a@example.com>; helo=x.example.com')).toEqual({ clientIp: '192.0.2.1', envelopeFrom: 'a@example.com', helo: 'x.example.com' })
  })
})
