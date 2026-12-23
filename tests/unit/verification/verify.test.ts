// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { verifyIndependently } from '../../../src/core/analysis/verification'
import { createMockResolver } from '../../../src/core/dns/mock'
import { DKIM_SAMPLE_DNS, DKIM_SAMPLE_MESSAGE } from '../../../src/core/dns/sampleRecords'
import { analysisFor, hop, messageFromRaw } from './helpers'

const NOW = 1767261600
const sampleHops = [hop({ hopNumber: 1, ip: '192.0.2.25', helo: 'mail.northwind-bank.example', byHost: 'mx.example.net' })]
const reported = [{ protocol: 'spf' as const, authservId: 'mx.example.net' }]

describe('verifyIndependently', () => {
  it('verifies the DKIM sample end to end with provenance', async () => {
    const message = messageFromRaw(DKIM_SAMPLE_MESSAGE)
    const resolver = createMockResolver(DKIM_SAMPLE_DNS)
    const result = await verifyIndependently(message, analysisFor(sampleHops, reported), { resolver, nowSeconds: NOW })

    expect(result.spf).toMatchObject({ result: 'pass', sourceType: 'independently-verified', evaluatedDomain: 'northwind-bank.example', online: false })
    expect(result.dkim).toHaveLength(1)
    expect(result.dkim[0]).toMatchObject({ result: 'pass', sourceType: 'independently-verified', evaluatedDomain: 'northwind-bank.example' })
    expect(result.dmarc).toMatchObject({ result: 'pass', sourceType: 'independently-verified' })
    expect(result.policy?.policy).toBe('reject')
    expect(result.organizationalDomain).toEqual({ domain: 'northwind-bank.example', method: 'dns-tree-walk' })
    expect(result.spfInputs?.ip).toBe('192.0.2.25')
    expect(result.errors).toEqual([])
    for (const entry of [result.spf, ...result.dkim, result.dmarc]) {
      expect(entry?.limitations.join(' ')).toMatch(/not when the message was delivered/)
      expect(entry?.evidence.length).toBeGreaterThan(0)
    }
    // Only names and types are queried; nothing from the message body.
    expect(result.queries.every(query => /^[a-z0-9._-]+$/.test(query.name))).toBe(true)
    expect(resolver.calls.some(call => call.name === 'mt2026._domainkey.northwind-bank.example')).toBe(true)
  })

  it('fails DMARC when the body was modified and SPF does not authorise the IP', async () => {
    const tampered = DKIM_SAMPLE_MESSAGE.replace('is ready', 'is overdue')
    const result = await verifyIndependently(messageFromRaw(tampered), analysisFor([hop({ ip: '198.51.100.66', byHost: 'mx.example.net' })], reported), {
      resolver: createMockResolver(DKIM_SAMPLE_DNS),
      nowSeconds: NOW,
    })
    expect(result.spf?.result).toBe('fail')
    expect(result.dkim[0].result).toBe('fail')
    expect(result.dmarc).toMatchObject({ result: 'fail' })
    expect(result.dmarc?.properties['policy.applied']).toBe('reject')
  })

  it('marks DKIM unavailable when only headers were supplied and records DNS failures without throwing', async () => {
    const headersOnly = messageFromRaw(DKIM_SAMPLE_MESSAGE, { rawBody: false })
    const broken = { id: 'broken', label: 'Broken resolver', query: async () => { throw new Error('network down') } }
    const result = await verifyIndependently(headersOnly, analysisFor(sampleHops, reported), { resolver: broken, nowSeconds: NOW })
    expect(result.dkim[0].sourceType).toBe('unavailable')
    expect(result.spf?.result).toBe('temperror')
    expect(result.dmarc?.result).toBe('temperror')
    expect(result.errors.length).toBeGreaterThan(0)
    expect(result.spf?.online).toBe(true)
  })

  it('reports SPF as unavailable when no client IP can be derived', async () => {
    const message = messageFromRaw(DKIM_SAMPLE_MESSAGE.replace(/Received:[^\r]*\r\n [^\r]*\r\n/, ''))
    const result = await verifyIndependently(message, analysisFor([]), { resolver: createMockResolver(DKIM_SAMPLE_DNS), nowSeconds: NOW })
    expect(result.spf).toMatchObject({ sourceType: 'unavailable', result: 'unknown' })
    expect(result.dmarc?.result).toBe('pass')
  })

  it.each([
    'v=spf1 exists:%{l}.lookup.example -all',
    'v=spf1 redirect=%{S}.lookup.example',
    'v=spf1 include:include.example -all',
  ])('does not disclose the mailbox when checking %s', async (record) => {
    const resolver = createMockResolver({
      'northwind-bank.example': { TXT: [record] },
      'include.example': { TXT: ['v=spf1 exists:%{l}.lookup.example -all'] },
    })
    const result = await verifyIndependently(messageFromRaw(DKIM_SAMPLE_MESSAGE), analysisFor(sampleHops, reported), { resolver, online: true })
    expect(result.spf).toMatchObject({ result: 'unknown', sourceType: 'unavailable' })
    expect(result.spf?.explanation).toContain('could disclose the sender mailbox')
    expect(resolver.calls.some(call => call.name.endsWith('.lookup.example'))).toBe(false)
  })
})
