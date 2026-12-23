// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { parseDmarcRecord, testingDowngrade } from '../../../src/core/analysis/dmarc/policy'
import { discoverDmarcPolicy, dmarcTreeWalk, selectOrganizationalDomain, treeWalkTargets } from '../../../src/core/analysis/dmarc/treewalk'
import { evaluateDmarc, type DmarcIdentifier } from '../../../src/core/analysis/dmarc/evaluate'
import { createMockResolver, type MockDnsRecords } from '../../../src/core/dns/mock'
import { createRunResolver } from '../../../src/core/dns/cache'

const queryFor = (records: MockDnsRecords) => createRunResolver(createMockResolver(records)).query

const dkim = (domain: string, authenticated = true): DmarcIdentifier => ({ identifier: 'dkim', domain, authenticated, label: `dkim ${domain}` })
const spf = (domain: string, authenticated = true): DmarcIdentifier => ({ identifier: 'spf', domain, authenticated, label: `spf ${domain}` })

describe('parseDmarcRecord', () => {
  it('parses RFC 9989 tags and defaults', () => {
    const policy = parseDmarcRecord('v=DMARC1; p=quarantine; sp=reject; np=reject; adkim=s; t=y; psd=n', 'example.com')
    expect(policy).toMatchObject({ policy: 'quarantine', subdomainPolicy: 'reject', nonExistentPolicy: 'reject', adkim: 'strict', aspf: 'relaxed', testing: true, psd: 'n' })
  })

  it('flags pct as obsolete and ignores it', () => {
    const policy = parseDmarcRecord('v=DMARC1; p=reject; pct=10', 'example.com')
    expect(policy?.policy).toBe('reject')
    expect(policy?.problems.join(' ')).toMatch(/pct/)
  })

  it('requires v=DMARC1 first and handles invalid p', () => {
    expect(parseDmarcRecord('p=reject; v=DMARC1', 'example.com')).toBeUndefined()
    expect(parseDmarcRecord('v=DMARC1; p=bogus; rua=mailto:dmarc@example.com', 'example.com')?.policy).toBe('none')
  })

  it('downgrades policies one level in testing mode', () => {
    expect(testingDowngrade('reject')).toBe('quarantine')
    expect(testingDowngrade('quarantine')).toBe('none')
    expect(testingDowngrade('none')).toBe('none')
  })
})

describe('DNS Tree Walk (RFC 9989 section 4.10)', () => {
  it('jumps from 8+ labels to the 7 right-most labels', () => {
    expect(treeWalkTargets('a.b.c.d.e.f.g.h.i.j.mail.example.com')).toEqual([
      'a.b.c.d.e.f.g.h.i.j.mail.example.com',
      'g.h.i.j.mail.example.com',
      'h.i.j.mail.example.com',
      'i.j.mail.example.com',
      'j.mail.example.com',
      'mail.example.com',
      'example.com',
      'com',
    ])
    expect(treeWalkTargets('mail.example.com')).toEqual(['mail.example.com', 'example.com', 'com'])
  })

  it('selects the record with the fewest labels as Organizational Domain', async () => {
    const walk = await dmarcTreeWalk('a.mail.example.com', queryFor({
      '_dmarc.mail.example.com': { TXT: ['v=DMARC1; p=none'] },
      '_dmarc.example.com': { TXT: ['v=DMARC1; p=reject'] },
    }))
    expect(walk.steps.map(step => step.domain)).toEqual(['a.mail.example.com', 'mail.example.com', 'example.com', 'com'])
    expect(selectOrganizationalDomain(walk)).toBe('example.com')
  })

  it('stops at psd=n and psd=y', async () => {
    const psdN = await dmarcTreeWalk('a.mail.example.com', queryFor({
      '_dmarc.mail.example.com': { TXT: ['v=DMARC1; p=none; psd=n'] },
      '_dmarc.example.com': { TXT: ['v=DMARC1; p=reject'] },
    }))
    expect(psdN.steps).toHaveLength(2)
    expect(selectOrganizationalDomain(psdN)).toBe('mail.example.com')

    const psdY = await dmarcTreeWalk('a.mail.example', queryFor({ '_dmarc.example': { TXT: ['v=DMARC1; p=reject; psd=y'] } }))
    expect(selectOrganizationalDomain(psdY)).toBe('mail.example')
  })

  it('discards multiple records and reports DNS errors', async () => {
    const multi = await dmarcTreeWalk('example.com', queryFor({ '_dmarc.example.com': { TXT: ['v=DMARC1; p=reject', 'v=DMARC1; p=none'] } }))
    expect(multi.found).toHaveLength(0)
    const failed = await discoverDmarcPolicy('example.com', queryFor({ '_dmarc.example.com': { status: 'SERVFAIL' } }))
    expect(failed.error).toBeTruthy()
  })

  it('falls back to the Organizational Domain policy', async () => {
    const discovery = await discoverDmarcPolicy('news.example.com', queryFor({ '_dmarc.example.com': { TXT: ['v=DMARC1; p=reject'] } }))
    expect(discovery).toMatchObject({ source: 'organizational', organizationalDomain: 'example.com' })
  })
})

describe('evaluateDmarc', () => {
  it('passes with an aligned DKIM pass under strict alignment', async () => {
    const result = await evaluateDmarc({ authorDomains: ['example.com'], identifiers: [dkim('example.com')] }, queryFor({ '_dmarc.example.com': { TXT: ['v=DMARC1; p=reject; adkim=s'] } }))
    expect(result.result).toBe('pass')
  })

  it('applies relaxed versus strict alignment', async () => {
    const records = (mode: string) => queryFor({ '_dmarc.example.com': { TXT: [`v=DMARC1; p=reject; aspf=${mode}`] } })
    const relaxed = await evaluateDmarc({ authorDomains: ['example.com'], identifiers: [spf('bounce.example.com')] }, records('r'))
    expect(relaxed.result).toBe('pass')
    const strict = await evaluateDmarc({ authorDomains: ['example.com'], identifiers: [spf('bounce.example.com')] }, records('s'))
    expect(strict.result).toBe('fail')
    expect(strict.appliedPolicy).toBe('reject')
  })

  it('ignores unauthenticated and unrelated identifiers', async () => {
    const query = queryFor({ '_dmarc.example.com': { TXT: ['v=DMARC1; p=quarantine'] } })
    const result = await evaluateDmarc({ authorDomains: ['example.com'], identifiers: [dkim('example.com', false), dkim('example.net'), spf('example.org')] }, query)
    expect(result.result).toBe('fail')
    expect(result.policyTag).toBe('p')
  })

  it('uses sp for existing subdomains and np for non-existent ones', async () => {
    const records: MockDnsRecords = {
      '_dmarc.example.com': { TXT: ['v=DMARC1; p=none; sp=quarantine; np=reject'] },
      'real.example.com': { A: ['192.0.2.1'] },
    }
    const existing = await evaluateDmarc({ authorDomains: ['real.example.com'], identifiers: [] }, queryFor(records))
    expect(existing).toMatchObject({ result: 'fail', policyTag: 'sp', appliedPolicy: 'quarantine' })
    const missing = await evaluateDmarc({ authorDomains: ['ghost.example.com'], identifiers: [] }, queryFor(records))
    expect(missing).toMatchObject({ result: 'fail', policyTag: 'np', appliedPolicy: 'reject', authorExists: false })
  })

  it('downgrades the applied policy when t=y and ignores pct', async () => {
    const result = await evaluateDmarc({ authorDomains: ['example.com'], identifiers: [] }, queryFor({ '_dmarc.example.com': { TXT: ['v=DMARC1; p=reject; t=y; pct=0'] } }))
    expect(result).toMatchObject({ result: 'fail', requestedPolicy: 'reject', appliedPolicy: 'quarantine', testing: true })
  })

  it('returns none without a record and temperror on DNS failure', async () => {
    expect((await evaluateDmarc({ authorDomains: ['example.com'], identifiers: [dkim('example.com')] }, queryFor({}))).result).toBe('none')
    const failing = await evaluateDmarc({ authorDomains: ['example.com'], identifiers: [] }, queryFor({ '_dmarc.example.com': { status: 'SERVFAIL' } }))
    expect(failing.result).toBe('temperror')
  })
})
