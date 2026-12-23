import { describe, expect, it } from 'vitest'
import { parseReceived } from '../../../src/core/analysis/received/parse'
import { analyseRouting, ROUTING_LIMITATIONS } from '../../../src/core/analysis/routing/analyse'
import { LEGITIMATE, OPTIONS, message, trusted } from './helpers'

describe('parseReceived', () => {
  it('parses Postfix style with HELO name, rDNS and IP, TLS comment and for clause', () => {
    const r = parseReceived('from helo.example.org (mail.example.org [192.0.2.25]) (using TLSv1.3 with cipher TLS_AES_256_GCM_SHA384 (256/256 bits)) by mx.example.net (Postfix) with ESMTPS id 4XyZ for <bob@example.net>; Tue, 1 Apr 2025 10:00:00 +0000')
    expect(r.helo).toBe('helo.example.org')
    expect(r.reverseDns).toBe('mail.example.org')
    expect(r.fromIp?.ip).toBe('192.0.2.25')
    expect(r.fromIp?.classification).toBe('documentation')
    expect(r.byHost).toBe('mx.example.net')
    expect(r.protocol).toBe('ESMTPS')
    expect(r.tls).toMatch(/TLS/i)
    expect(r.id).toBe('4XyZ')
    expect(r.for).toContain('bob@example.net')
    expect(r.timestamp?.iso).toBe('2025-04-01T10:00:00.000Z')
  })

  it('parses Exim style with explicit helo= and tls version/cipher', () => {
    const r = parseReceived('from mail.example.org ([198.51.100.7] helo=client.example.org) by mx.example.net with esmtpsa (TLS1.3) tls TLS_AES_256_GCM_SHA384 (Exim 4.96) (envelope-from <a@example.org>) id 1abcD-000 for b@example.net; Tue, 01 Apr 2025 10:00:00 +0000')
    expect(r.helo).toBe('client.example.org')
    expect(r.fromIp?.ip).toBe('198.51.100.7')
    expect(r.protocol?.toUpperCase()).toBe('ESMTPSA')
    expect(r.tls).toBeTruthy()
    expect(r.envelopeFrom).toContain('a@example.org')
  })

  it('parses Gmail-style IPv6 hops and TLS version= cipher= details', () => {
    const r = parseReceived('from mail-sor-f41.example.com (mail-sor-f41.example.com. [2001:db8::41]) by mx.example.com with SMTPS id a1sor for <x@example.com> (Google Transport Security); (version=TLS1_3 cipher=TLS_AES_128_GCM_SHA256 bits=128/128); Tue, 01 Apr 2025 03:00:00 -0700 (PDT)')
    expect(r.fromIp?.version).toBe(6)
    expect(r.fromIp?.ip).toBe('2001:db8::41')
    expect(r.tls).toMatch(/TLS1_3/)
    expect(r.timestamp?.iso).toBe('2025-04-01T10:00:00.000Z')
  })

  it('parses Exchange-style hops with bare IP comments and Microsoft SMTP Server details', () => {
    const r = parseReceived('from DM6PR01MB1234.prod.example.com (2001:db8:1::5) by DM6PR01MB5678.prod.example.com (2001:db8:1::6) with Microsoft SMTP Server (version=TLS1_2, cipher=TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384) id 15.20.1234.5; Tue, 1 Apr 2025 10:00:00 +0000')
    expect(r.fromHost).toBe('DM6PR01MB1234.prod.example.com')
    expect(r.fromIp?.ip).toBe('2001:db8:1::5')
    expect(r.byHost).toBe('DM6PR01MB5678.prod.example.com')
    expect(r.byIp?.ip).toBe('2001:db8:1::6')
    expect(r.tls).toMatch(/TLS1_2/)
  })

  it('parses by-only and LMTP local delivery headers', () => {
    const r = parseReceived('by mailbox.example.net (Dovecot) with LMTP id abc; Tue, 1 Apr 2025 10:00:00 +0000')
    expect(r.fromHost).toBeUndefined()
    expect(r.byHost).toBe('mailbox.example.net')
    expect(r.protocol).toBe('LMTP')
  })

  it('tolerates garbage without throwing', () => {
    const r = parseReceived('((( nonsense ;; ')
    expect(r.byHost).toBeUndefined()
  })
})

describe('analyseRouting', () => {
  it('orders hops oldest first and computes delays', () => {
    const routing = analyseRouting(message(LEGITIMATE), OPTIONS)
    expect(routing.hops).toHaveLength(2)
    expect(routing.hops[0].byHost).toBe('mail.northwind-bank.example')
    expect(routing.hops[1].byHost).toBe('mx.example.net')
    expect(routing.hops[1].delaySeconds).toBe(4)
    expect(routing.limitations).toEqual(ROUTING_LIMITATIONS)
  })

  it('marks every hop unknown without a trust boundary and identifies the boundary when configured', () => {
    expect(analyseRouting(message(LEGITIMATE), OPTIONS).hops.every(h => h.trust === 'unknown')).toBe(true)
    const routing = analyseRouting(message(LEGITIMATE), trusted())
    expect(routing.hops.map(h => h.trust)).toEqual(['untrusted', 'trusted'])
    expect(routing.originatingHop?.hopNumber).toBe(2)
    expect(routing.originatingHop?.ip?.ip).toBe('192.0.2.10')
    expect(routing.originatingHop?.basis).toBe('trust-boundary')
  })

  it('flags negative delays, large delays and private addresses', () => {
    const routing = analyseRouting(message(`
Received: from b.example.org (b.example.org [192.0.2.2]) by c.example.net with ESMTP; Tue, 1 Apr 2025 09:00:00 +0000
Received: from a.example.org (a.example.org [10.1.2.3]) by b.example.org with ESMTP; Tue, 1 Apr 2025 10:00:00 +0000
Received: from z.example.org (z.example.org [192.0.2.9]) by a.example.org with ESMTP; Mon, 31 Mar 2025 06:00:00 +0000
`), OPTIONS)
    const codes = routing.warnings.map(w => w.code)
    expect(codes).toContain('timestamp-order')
    expect(codes).toContain('large-delay')
    expect(codes).toContain('private-ip')
  })

  it('flags HELO versus rDNS mismatch', () => {
    const routing = analyseRouting(message('Received: from bank.example.com (unknown.example.org [192.0.2.44]) by mx.example.net with ESMTP; Tue, 1 Apr 2025 10:00:00 +0000'), OPTIONS)
    expect(routing.warnings.map(w => w.code)).toContain('hostname-mismatch')
  })

  it('warns when there are no Received headers and reports X-Originating-IP informationally', () => {
    const routing = analyseRouting(message('From: a@example.com\nX-Originating-IP: [198.51.100.23]'), OPTIONS)
    expect(routing.warnings[0].code).toBe('no-received')
    expect(routing.relatedHeaders?.[0].ips[0].ip).toBe('198.51.100.23')
  })
})
