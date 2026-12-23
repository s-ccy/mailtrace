import { describe, expect, it } from 'vitest'
import { collectReportedResults, parseAuthenticationResults, parseReceivedSpf } from '../../../src/core/analysis/authentication/reported'
import { analyseAuthentication, computeAlignment, reliedResults } from '../../../src/core/analysis/authentication/analyse'
import { LEGITIMATE, OPTIONS, message, trusted } from './helpers'

describe('parseAuthenticationResults', () => {
  it('parses authserv-id, version, multiple resinfo, reasons, properties and comments', () => {
    const parsed = parseAuthenticationResults('mx.example.net 1; spf=pass (sender IP is 192.0.2.10) smtp.mailfrom=bounce@example.com; dkim=fail reason="signature did not verify" header.d=example.com header.s=sel1 header.i=@example.com; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=example.com')
    expect(parsed.authservId).toBe('mx.example.net')
    expect(parsed.version).toBe('1')
    expect(parsed.results.map(r => `${r.method}=${r.result}`)).toEqual(['spf=pass', 'dkim=fail', 'dmarc=pass'])
    expect(parsed.results[0].properties['smtp.mailfrom']).toBe('bounce@example.com')
    expect(parsed.results[0].comments.join(' ')).toContain('192.0.2.10')
    expect(parsed.results[1].reason).toBe('signature did not verify')
    expect(parsed.results[1].properties['header.d']).toBe('example.com')
    expect(parsed.results[2].comments.join(' ')).toContain('p=REJECT')
  })

  it('handles "none" and comments around the authserv-id', () => {
    const parsed = parseAuthenticationResults('(comment) mx.example.net (another); none')
    expect(parsed.authservId).toBe('mx.example.net')
    expect(parsed.none).toBe(true)
    expect(parsed.results).toHaveLength(0)
  })

  it('parses method versions and unusual spacing', () => {
    const parsed = parseAuthenticationResults('mx.example.net;spf = softfail smtp.mailfrom = a@example.org ; dkim/1=pass header.d=example.org')
    expect(parsed.results[0].result).toBe('softfail')
    expect(parsed.results[0].properties['smtp.mailfrom']).toBe('a@example.org')
    expect(parsed.results[1].method).toBe('dkim')
  })
})

describe('parseReceivedSpf', () => {
  it('parses result, comment and key-value pairs', () => {
    const parsed = parseReceivedSpf('Fail (mx.example.net: domain of a@example.org does not designate 192.0.2.5 as permitted sender) client-ip=192.0.2.5; envelope-from="a@example.org"; helo=mail.example.org; receiver=mx.example.net;')
    expect(parsed.result).toBe('fail')
    expect(parsed.properties['client-ip']).toBe('192.0.2.5')
    expect(parsed.properties['envelope-from']).toBe('a@example.org')
    expect(parsed.properties.helo).toBe('mail.example.org')
  })
})

describe('collectReportedResults and provenance', () => {
  it('labels every entry as reported with authserv-id, trust and limitations', () => {
    const reported = collectReportedResults(message(LEGITIMATE), trusted().trustBoundary)
    const entry = reported.spf[0]
    expect(entry.sourceType).toBe('reported')
    expect(entry.authservId).toBe('mx.example.net')
    expect(entry.reporterTrust).toBe('trusted')
    expect(entry.confidence).toBe('high')
    expect(entry.evaluatedDomain).toBe('northwind-bank.example')
    expect(entry.limitations.join(' ')).toMatch(/not re-verified|claim/i)
    expect(entry.online).toBe(false)
  })

  it('treats unknown reporters as not trusted with lower confidence', () => {
    const reported = collectReportedResults(message(LEGITIMATE), OPTIONS.trustBoundary)
    expect(reported.spf[0].reporterTrust).not.toBe('trusted')
    expect(reported.spf[0].confidence).not.toBe('high')
  })

  it('prefers the topmost trusted Authentication-Results and notes disagreements', () => {
    const msg = message(`
Authentication-Results: mx.example.net; dmarc=fail header.from=northwind-bank.example
Authentication-Results: forged.example.org; dmarc=pass header.from=northwind-bank.example
From: a@northwind-bank.example
`)
    const reported = collectReportedResults(msg, trusted().trustBoundary)
    expect(reported.primaryAuthservId).toBe('mx.example.net')
    const auth = analyseAuthentication(msg, trusted())
    expect(reliedResults(auth, 'dmarc').map(e => e.result)).toEqual(['fail'])
    expect(reported.notes.join(' ')).toMatch(/disagree|differ|inconsisten/i)
  })

  it('reports ARC results as informational entries', () => {
    const msg = message(`
ARC-Seal: i=1; a=rsa-sha256; cv=none; d=lists.example.org; s=arc; b=abc
ARC-Authentication-Results: i=1; lists.example.org; spf=pass smtp.mailfrom=example.com; dkim=pass header.d=example.com
From: a@example.com
`)
    const auth = analyseAuthentication(msg, OPTIONS)
    expect(auth.arc.length).toBeGreaterThan(0)
    expect(auth.arc.every(e => e.protocol === 'arc' && e.sourceType === 'reported')).toBe(true)
  })

  it('adds unavailable entries when nothing is reported', () => {
    const auth = analyseAuthentication(message('From: a@example.com'), OPTIONS)
    expect(auth.spf[0].sourceType).toBe('unavailable')
    expect(auth.dmarc[0].sourceType).toBe('unavailable')
  })
})

describe('offline DMARC alignment', () => {
  it('aligns relaxed when SPF passes for a subdomain of the author domain', () => {
    const auth = analyseAuthentication(message(LEGITIMATE.replace('smtp.mailfrom=bounces@northwind-bank.example', 'smtp.mailfrom=bounces@mail.northwind-bank.example')), trusted())
    expect(auth.alignment.anyAligned).toBe(true)
    expect(auth.alignment.organizationalDomainMethod).toBe('psl-approximation')
    const spf = auth.alignment.checks.find(c => c.identifier === 'spf')
    expect(spf?.relaxed).toBe(true)
    expect(spf?.strict).toBe(false)
    expect(auth.alignment.limitations.join(' ')).toMatch(/Public Suffix List/)
  })

  it('is false when passing identifiers belong to unrelated domains', () => {
    const msg = message(`
Authentication-Results: mx.example.net; spf=pass smtp.mailfrom=x@mailer.example.org; dkim=pass header.d=mailer.example.org
From: a@northwind-bank.example
`)
    const auth = analyseAuthentication(msg, trusted())
    expect(auth.alignment.anyAligned).toBe(false)
    expect(auth.alignment.explanation).toMatch(/No authenticated identifier aligns/)
  })

  it('is undeterminable for an unverified DKIM signature only', () => {
    const msg = message('DKIM-Signature: v=1; a=rsa-sha256; d=example.com; s=s1; h=from; bh=YQ==; b=Yg==\nFrom: a@example.com')
    const auth = analyseAuthentication(msg, OPTIONS)
    expect(auth.alignment.anyAligned).toBeNull()
  })

  it('uses strict mode from a verified policy and a tree-walk org domain', () => {
    const alignment = computeAlignment({
      authorDomain: 'example.com',
      dkim: [{ id: 'v', protocol: 'dkim', sourceType: 'independently-verified', reporterTrust: 'trusted', evaluatedDomain: 'mail.example.com', result: 'pass', confidence: 'high', limitations: [], evidence: [], online: true, properties: {}, explanation: '', recommendedSteps: [] }],
      signatures: [],
      policy: { recordDomain: '_dmarc.example.com', record: 'v=DMARC1; p=reject; adkim=s', tags: {}, adkim: 'strict', aspf: 'relaxed', testing: false, problems: [] },
      treeWalkOrganizationalDomain: 'example.com',
    })
    expect(alignment.organizationalDomainMethod).toBe('dns-tree-walk')
    expect(alignment.anyAligned).toBe(false)
  })

  it('cannot select an author domain with multiple From addresses', () => {
    const auth = analyseAuthentication(message('From: a@example.com, b@example.org'), OPTIONS)
    expect(auth.alignment.authorDomain).toBeUndefined()
    expect(auth.alignment.organizationalDomainMethod).toBe('unavailable')
  })
})
