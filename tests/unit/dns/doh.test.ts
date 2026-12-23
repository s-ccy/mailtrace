// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { createDohResolver, DOH_PROVIDERS, getDohProvider, parseDohJson, parseTxtData, validateDohEndpoint } from '../../../src/core/dns/doh'
import { createMockResolver } from '../../../src/core/dns/mock'
import { createRunResolver } from '../../../src/core/dns/cache'
import { normaliseQueryName, reverseName } from '../../../src/core/dns/name'
import type { DnsQueryLog } from '../../../src/core/dns/types'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/dns-json' } })
}

describe('DoH providers and endpoint validation', () => {
  it('lists HTTPS JSON providers', () => {
    expect(DOH_PROVIDERS.map(provider => provider.id)).toEqual(['cloudflare', 'google'])
    for (const provider of DOH_PROVIDERS) expect(() => validateDohEndpoint(provider.endpoint)).not.toThrow()
    expect(getDohProvider('google')?.endpoint).toBe('https://dns.google/resolve')
  })

  it('rejects insecure or unsafe endpoints', () => {
    expect(() => validateDohEndpoint('http://dns.example.com/dns-query')).toThrow(/https/)
    expect(() => validateDohEndpoint('https://user:pass@dns.example.com/dns-query')).toThrow(/credentials/)
    expect(() => validateDohEndpoint('https://dns.example.com/dns-query?x=1')).toThrow(/query string/)
    expect(() => validateDohEndpoint('not a url')).toThrow()
    expect(() => createDohResolver('http://dns.example.com/')).toThrow()
  })
})

describe('parseTxtData', () => {
  it('unquotes and concatenates character-strings', () => {
    expect(parseTxtData('"v=spf1 ip4:192.0.2.0/24 " "-all"')).toBe('v=spf1 ip4:192.0.2.0/24 -all')
    expect(parseTxtData('"say \\"hi\\"" "a\\059b"')).toBe('say "hi"a;b')
    expect(parseTxtData('v=DMARC1; p=none')).toBe('v=DMARC1; p=none')
  })
})

describe('parseDohJson', () => {
  it('distinguishes NOERROR, NODATA, NXDOMAIN and SERVFAIL', () => {
    const ok = parseDohJson({ Status: 0, Answer: [
      { name: 'example.com.', type: 5, TTL: 60, data: 'alias.example.com.' },
      { name: 'example.com.', type: 16, TTL: 300, data: '"v=spf1 -all"' },
    ] }, 'TXT')
    expect(ok).toEqual({ status: 'NOERROR', answers: [{ name: 'example.com', type: 'TXT', data: 'v=spf1 -all', ttl: 300 }] })
    expect(parseDohJson({ Status: 0 }, 'TXT')).toEqual({ status: 'NOERROR', answers: [] })
    expect(parseDohJson({ Status: 3 }, 'A').status).toBe('NXDOMAIN')
    expect(parseDohJson({ Status: 2 }, 'A').status).toBe('SERVFAIL')
    expect(parseDohJson({ Status: 9 }, 'A').status).toBe('ERROR')
    expect(parseDohJson('nonsense', 'A').status).toBe('ERROR')
  })

  it('normalises MX data', () => {
    expect(parseDohJson({ Status: 0, Answer: [{ name: 'example.com', type: 15, data: '10 mx.example.com.' }] }, 'MX').answers[0].data).toBe('10 mx.example.com')
  })
})

describe('createDohResolver', () => {
  it('sends only the name and type, with the JSON accept header', async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => jsonResponse({ Status: 0, Answer: [{ name: 'example.com', type: 1, data: '192.0.2.1' }] }))
    const log: DnsQueryLog[] = []
    const resolver = createDohResolver(DOH_PROVIDERS[0], { fetchImpl: fetchImpl as typeof fetch, onQuery: entry => log.push(entry) })
    const response = await resolver.query('Example.COM.', 'A')
    expect(response.answers[0].data).toBe('192.0.2.1')
    const [input, init] = fetchImpl.mock.calls[0]
    const url = new URL(String(input))
    expect(url.origin + url.pathname).toBe('https://cloudflare-dns.com/dns-query')
    expect([...url.searchParams.keys()].sort()).toEqual(['name', 'type'])
    expect(url.searchParams.get('name')).toBe('example.com')
    expect(url.searchParams.get('type')).toBe('A')
    expect(init?.headers).toEqual({ accept: 'application/dns-json' })
    expect(init?.credentials).toBe('omit')
    expect(log).toHaveLength(1)
    expect(log[0]).toMatchObject({ name: 'Example.COM.', type: 'A', status: 'NOERROR' })
  })

  it('converts HTTP errors, network errors and timeouts into ERROR responses', async () => {
    const httpError = createDohResolver('https://dns.example.com/resolve', { fetchImpl: (async () => jsonResponse({}, 500)) as typeof fetch })
    expect((await httpError.query('example.com', 'A')).error).toMatch(/HTTP 500/)
    const network = createDohResolver('https://dns.example.com/resolve', { fetchImpl: (async () => { throw new TypeError('Failed to fetch') }) as typeof fetch })
    expect((await network.query('example.com', 'A')).status).toBe('ERROR')
    const hanging = ((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    })) as typeof fetch
    const slow = createDohResolver('https://dns.example.com/resolve', { fetchImpl: hanging, timeoutMs: 20 })
    const timedOut = await slow.query('example.com', 'TXT')
    expect(timedOut.status).toBe('ERROR')
    expect(timedOut.error).toMatch(/timed out/)
  })

  it('refuses invalid names without contacting the resolver', async () => {
    const fetchImpl = vi.fn()
    const resolver = createDohResolver(DOH_PROVIDERS[1], { fetchImpl: fetchImpl as unknown as typeof fetch })
    expect((await resolver.query('bad name with spaces', 'TXT')).status).toBe('ERROR')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('mock resolver and run cache', () => {
  it('returns NXDOMAIN for unknown names and NODATA for missing types', async () => {
    const resolver = createMockResolver({ 'example.com': { A: ['192.0.2.1'] } })
    expect((await resolver.query('unknown.example.com', 'A')).status).toBe('NXDOMAIN')
    expect(await resolver.query('example.com', 'TXT')).toEqual({ status: 'NOERROR', answers: [] })
    expect((await resolver.query('EXAMPLE.com', 'A')).answers[0].data).toBe('192.0.2.1')
  })

  it('de-duplicates queries, logs them and never throws', async () => {
    const resolver = createMockResolver({ 'example.com': { TXT: ['hello'] } })
    const run = createRunResolver(resolver)
    await Promise.all([run.query('example.com', 'TXT'), run.query('Example.com.', 'TXT')])
    expect(resolver.calls).toHaveLength(1)
    expect(run.log).toHaveLength(1)
    expect(run.log[0]).toMatchObject({ name: 'example.com', type: 'TXT', status: 'NOERROR' })
    expect(typeof run.log[0].durationMs).toBe('number')

    const throwing = createRunResolver({ id: 'x', label: 'x', query: async () => { throw new Error('boom') } })
    expect(await throwing.query('example.com', 'A')).toMatchObject({ status: 'ERROR', error: 'boom' })
  })
})

describe('DNS names', () => {
  it('normalises names and builds reverse names', () => {
    expect(normaliseQueryName('_dmarc.Example.COM.')).toBe('_dmarc.example.com')
    expect(normaliseQueryName('a..b')).toBeUndefined()
    expect(reverseName('192.0.2.5')).toBe('5.2.0.192.in-addr.arpa')
    expect(reverseName('2001:db8::1')).toBe('1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa')
  })
})
