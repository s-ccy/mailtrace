import { describe, expect, it } from 'vitest'
import { analyseUrl, analyseUrls } from '../../../src/core/analysis/urls/analyse'
import { extractUrls, extractUrlsFromHtml, extractUrlsFromText } from '../../../src/core/analysis/urls/extract'
import { message, withBody } from './helpers'

const rules = (url: string, anchorText?: string, referenceDomains: string[] = []) =>
  analyseUrl(url, [{ source: anchorText ? 'html-href' : 'text-body', anchorText, element: anchorText ? 'a' : undefined }], 'u', { referenceDomains }).indicators.map(i => i.ruleId)

describe('URL extraction', () => {
  it('extracts URLs from text and trims trailing punctuation and brackets', () => {
    expect(extractUrlsFromText('See https://example.com/a?b=1. And (http://example.org/x) or www.example.net!')).toEqual([
      'https://example.com/a?b=1', 'http://example.org/x', 'www.example.net',
    ])
  })

  it('extracts href, form action and image sources with anchor text, ignoring scripts and relative links', () => {
    const found = extractUrlsFromHtml('<p>Visit <a href=" https://login.example.org/ ">https://bank.example.com</a> <a href="#top">top</a><a href="/rel">rel</a></p><form action="https://collect.example.org/post"></form><img src="https://tracker.example.org/p.gif"><script>var u="https://script.example.org"</script><p>text https://text.example.org/x</p>')
    const byUrl = Object.fromEntries(found.map(f => [f.url, f.occurrence]))
    expect(byUrl['https://login.example.org/'].anchorText).toBe('https://bank.example.com')
    expect(byUrl['https://collect.example.org/post'].element).toBe('form')
    expect(byUrl['https://tracker.example.org/p.gif'].element).toBe('img')
    expect(byUrl['https://text.example.org/x'].source).toBe('html-text')
    expect(found.some(f => f.url.includes('script.example.org'))).toBe(false)
    expect(found.some(f => f.url === '#top' || f.url === '/rel')).toBe(false)
  })

  it('extracts List-Unsubscribe header URLs, deduplicates and enforces the URL cap', () => {
    const msg = withBody('List-Unsubscribe: <mailto:unsub@example.com>, <https://example.com/unsub?id=1>', { text: 'https://a.example.com https://a.example.com https://b.example.com https://c.example.com' })
    const extraction = extractUrls(msg, 3)
    expect(extraction.urls.map(u => u.url)).toEqual(['https://a.example.com', 'https://b.example.com', 'https://c.example.com'])
    expect(extraction.urls[0].occurrences).toHaveLength(2)
    expect(extraction.limitReached).toBe(true)
    const all = extractUrls(msg, 100)
    expect(all.urls.some(u => u.url === 'mailto:unsub@example.com' && u.occurrences[0].source === 'header')).toBe(true)
  })

  it('records that header URLs were scanned even without a body', () => {
    const result = analyseUrls(message('From: a@example.com'), { maxUrls: 10 })
    expect(result.urls).toHaveLength(0)
    expect(result.sourcesScanned.join(' ')).toMatch(/headers/)
  })
})

describe('URL indicators', () => {
  it('detects anchor-text mismatch by registrable domain only', () => {
    expect(rules('https://secure.attacker.example/login', 'https://www.northwind-bank.example')).toContain('urls.anchor-mismatch')
    expect(rules('https://secure.attacker.example/login', 'Visit northwind-bank.example today')).toContain('urls.anchor-mismatch')
    expect(rules('https://www.northwind-bank.example/login', 'northwind-bank.example')).not.toContain('urls.anchor-mismatch')
    expect(rules('https://secure.attacker.example/login', 'Click here')).not.toContain('urls.anchor-mismatch')
  })

  it('detects IP hosts including integer, hex and IPv6 forms', () => {
    expect(rules('http://192.0.2.1/login')).toContain('urls.ip-host')
    const obfuscated = analyseUrl('http://3221225985/login', [], 'u')
    expect(obfuscated.ip?.ip).toBe('192.0.2.1')
    expect(obfuscated.indicators.find(i => i.ruleId === 'urls.ip-host')?.explanation).toMatch(/obfuscated/)
    expect(analyseUrl('http://0xC0.0x00.0x02.0x01/', [], 'u').indicators.find(i => i.ruleId === 'urls.ip-host')?.explanation).toMatch(/obfuscated/)
    expect(rules('http://[2001:db8::1]/')).toContain('urls.ip-host')
  })

  it('detects punycode and confusable hostnames', () => {
    const cyrillic = analyseUrl('https://n\u043erthwind-bank.example/', [], 'u')
    expect(cyrillic.indicators.map(i => i.ruleId)).toEqual(expect.arrayContaining(['urls.punycode', 'urls.confusable']))
    expect(cyrillic.asciiHostname).toMatch(/^xn--/)
    expect(cyrillic.confusables[0].resembles).toBe('o')
    const legit = rules('https://m\u00fcnchen.example/')
    expect(legit).toContain('urls.punycode')
    expect(legit).not.toContain('urls.confusable')
  })

  it('detects shorteners, user info, unusual ports and excessive subdomains', () => {
    expect(rules('https://bit.ly/abc')).toContain('urls.shortener')
    expect(rules('https://short.example/abc')).toContain('urls.shortener')
    expect(rules('https://northwind-bank.example@attacker.example/')).toContain('urls.userinfo')
    expect(rules('https://example.com:8443/')).toContain('urls.unusual-port')
    expect(rules('https://example.com/')).not.toContain('urls.unusual-port')
    expect(rules('https://a.b.c.d.example.com/')).toContain('urls.excessive-subdomains')
    expect(rules('https://a.b.example.com/')).not.toContain('urls.excessive-subdomains')
  })

  it('detects misleading hostnames embedding another domain or the From brand', () => {
    expect(rules('https://northwind-bank.example.attacker.test/login')).toContain('urls.misleading-hostname')
    expect(rules('https://northwind-login.attacker.test/', undefined, ['northwind-bank.example'])).not.toContain('urls.misleading-hostname')
    expect(rules('https://northwind.secure-portal.test/', undefined, ['northwind.example'])).toContain('urls.misleading-hostname')
    expect(rules('https://www.northwind.example/', undefined, ['northwind.example'])).not.toContain('urls.misleading-hostname')
  })

  it('detects redirect parameters, encoded characters and dangerous or non-web schemes', () => {
    expect(rules('https://redirect.example.com/out?url=https%3A%2F%2Fattacker.example%2F')).toContain('urls.redirect-parameter')
    expect(rules('https://example.com/search?q=hello')).not.toContain('urls.redirect-parameter')
    expect(rules('https://example.com/%6c%6f%67%69%6e')).toContain('urls.encoded-characters')
    expect(rules('https://example.com/a%2520b')).toContain('urls.encoded-characters')
    expect(rules('javascript:alert(1)')).toContain('urls.dangerous-scheme')
    expect(rules('data:text/html;base64,PGgxPg==')).toContain('urls.dangerous-scheme')
    expect(rules('vbscript:msgbox')).toContain('urls.dangerous-scheme')
    expect(rules('file:///C:/x')).toContain('urls.dangerous-scheme')
    expect(rules('mailto:someone@example.com')).toEqual(['urls.non-web-scheme'])
    expect(rules('tel:+44000000000')).toEqual(['urls.non-web-scheme'])
    expect(rules('http://example.com/')).toContain('urls.insecure-http')
    expect(rules('https://example.com/')).toEqual([])
  })

  it('lowers data:image in an img element and never claims the URL was visited', () => {
    const url = analyseUrl('data:image/png;base64,AAAA', [{ source: 'html-href', element: 'img' }], 'u')
    expect(url.indicators[0].severity).toBe('low')
    expect(analyseUrl('https://example.com/', [], 'u').explanation).toMatch(/has not visited/)
  })
})
