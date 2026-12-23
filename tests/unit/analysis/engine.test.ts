import { describe, expect, it } from 'vitest'
import { ENGINE_VERSION, analyseMessage, applyVerification } from '../../../src/core/analysis'
import { inspectHeaders } from '../../../src/core/analysis/headers/inspect'
import { SCORE_WEIGHTS, SCORING_METHOD, assess } from '../../../src/core/analysis/findings/summary'
import { mapMitre } from '../../../src/core/mitre'
import type { AuthResultEntry, Finding, IndependentVerification } from '../../../src/core/analysis/types'
import { RULES } from '../../../src/core/analysis/rules'
import { LEGITIMATE, OPTIONS, message, trusted, withBody } from './helpers'

const ruleIds = (findings: Finding[]) => findings.map(f => f.ruleId)

const PHISH = `
Received: from northwind-bank.example (unknown.example.org [203.0.113.50])
	by mx.example.net (Postfix) with ESMTP id 1A; Tue, 1 Apr 2025 10:00:05 +0000
Authentication-Results: mx.example.net; spf=fail smtp.mailfrom=billing@n0rthwind-bank.example; dkim=none; dmarc=fail header.from=n0rthwind-bank.example
From: "Northwind Bank" <billing@n0rthwind-bank.example>
Reply-To: northwind.billing@gmail.com
To: jane.doe@example.net
Subject: Urgent: verify your account
Date: Tue, 1 Apr 2025 10:00:00 +0000
Message-ID: <x1@n0rthwind-bank.example>
`

function verifiedEntry(protocol: 'spf' | 'dkim' | 'dmarc', result: string, domain: string): AuthResultEntry {
  return { id: `verified-${protocol}`, protocol, sourceType: 'independently-verified', reporterTrust: 'trusted', evaluatedDomain: domain, result, confidence: 'high', limitations: ['Current DNS records were used.'], evidence: [], online: true, resolver: 'doh.example', properties: {}, explanation: `${protocol} ${result}`, recommendedSteps: [] }
}

describe('inspectHeaders', () => {
  it('describes every priority header, marks absent ones and detects duplicate singletons', () => {
    const inspection = inspectHeaders(message(`${LEGITIMATE}Subject: duplicate\n`), { now: OPTIONS.now })
    const subject = inspection.find(h => h.key === 'subject')
    expect(subject?.occurrences).toHaveLength(2)
    expect(subject?.anomalies.join(' ')).toMatch(/only once/)
    const replyTo = inspection.find(h => h.key === 'reply-to')
    expect(replyTo?.present).toBe(false)
    expect(replyTo?.purpose).toBeTruthy()
    expect(inspection.find(h => h.key === 'from')?.occurrences[0].parsed).toContain('alerts@northwind-bank.example')
  })
})

describe('analyseMessage', () => {
  it('produces a deterministic, low-indicator result for a consistent message', () => {
    const msg = message(LEGITIMATE)
    const a = analyseMessage(msg, trusted())
    const b = analyseMessage(msg, trusted())
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    expect(a.engineVersion).toBe(ENGINE_VERSION)
    expect(a.analysedAt).toBe(OPTIONS.now)
    expect(a.findings.filter(f => f.severity !== 'informational')).toEqual([])
    expect(a.summary.assessment).toBe('no-significant-indicators')
    expect(a.authentication.alignment.anyAligned).toBe(true)
    expect(a.mitre).toEqual([])
    expect(a.overview.hopCount).toBe(2)
    expect(a.missingChecks.map(c => c.check)).toContain('Independent SPF, DKIM and DMARC verification')
  })

  it('every finding uses a catalogued rule with complete explanation fields', () => {
    const result = analyseMessage(message(PHISH), trusted())
    for (const finding of result.findings) {
      expect(RULES[finding.ruleId]).toBeDefined()
      expect(finding.whyItMatters).toBeTruthy()
      expect(finding.recommendedAction).toBeTruthy()
      expect(finding.evidence.length).toBeGreaterThan(0)
    }
  })

  it('flags a lookalike phishing message with trusted reported failures', () => {
    const result = analyseMessage(message(PHISH), trusted())
    const ids = ruleIds(result.findings)
    expect(ids).toEqual(expect.arrayContaining(['auth.spf-fail', 'auth.dmarc-fail', 'identity.reply-to-mismatch', 'identity.freemail-reply-to', 'routing.hostname-mismatch']))
    expect(result.findings.find(f => f.ruleId === 'auth.dmarc-fail')?.confidence).toBe('high')
    expect(['suspicious', 'highly-suspicious']).toContain(result.summary.assessment)
    expect(result.findings.some(f => f.severity === 'critical')).toBe(false)
  })

  it('lowers confidence for reported failures from untrusted reporters and adds auth.untrusted-reporter', () => {
    const result = analyseMessage(message(PHISH), OPTIONS)
    expect(ruleIds(result.findings)).toContain('auth.untrusted-reporter')
    expect(result.findings.find(f => f.ruleId === 'auth.dmarc-fail')?.confidence).not.toBe('high')
  })

  it('escalates to critical only with strong auth, identity and payload signals together', () => {
    const msg = withBody(PHISH.replace('Reply-To: northwind.billing@gmail.com\n', ''), {
      html: '<a href="https://n0rthwind-bank.example.attacker.test/login">https://www.northwind-bank.example/login</a> <a href="https://northwind-bank.example/">home</a>',
    })
    const result = analyseMessage(msg, trusted())
    const dmarc = result.findings.find(f => f.ruleId === 'auth.dmarc-fail')
    expect(dmarc?.severity).toBe('critical')
    expect(result.summary.assessment).toBe('highly-suspicious')
    expect(result.findings[0].severity).toBe('critical')
    // Without the trusted reporter the DMARC failure is not strong enough to escalate.
    expect(analyseMessage(msg, OPTIONS).findings.some(f => f.severity === 'critical')).toBe(false)
  })

  it('reports header problems: missing fields, multiple From and future dates', () => {
    const result = analyseMessage(message('From: a@example.com\nFrom: b@example.org\nDate: Tue, 1 Apr 2031 10:00:00 +0000'), OPTIONS)
    const ids = ruleIds(result.findings)
    expect(ids).toEqual(expect.arrayContaining(['parse.incomplete-headers', 'headers.multiple-from', 'headers.future-date', 'headers.missing-message-id', 'routing.no-received', 'auth.no-results']))
  })

  it('treats a tiny header set without indicators as insufficient evidence', () => {
    const result = analyseMessage(message('Subject: hello'), OPTIONS)
    expect(result.summary.assessment).toBe('insufficient-evidence')
  })

  it('reports attachments and missing checks for a header-only input', () => {
    const msg = message(LEGITIMATE, { attachments: [{ filename: 'invoice.pdf.exe', mimeType: 'application/octet-stream', size: 100, warnings: [] }] })
    const result = analyseMessage(msg, trusted())
    expect(ruleIds(result.findings)).toEqual(expect.arrayContaining(['attachments.double-extension', 'attachments.executable']))
    expect(result.mitre.map(m => m.techniqueId)).toEqual(expect.arrayContaining(['T1566', 'T1566.001']))
    expect(result.missingChecks.map(c => c.check)).toEqual(expect.arrayContaining(['URL and content analysis', 'DKIM body hash']))
  })
})

describe('summary and scoring', () => {
  it('documents weights and a deterministic score', () => {
    expect(SCORING_METHOD).toMatch(/not a probability/)
    expect(SCORE_WEIGHTS.critical).toBeGreaterThan(SCORE_WEIGHTS.high)
    const result = analyseMessage(message(PHISH), trusted())
    const expected = Math.min(100, result.findings.reduce((t, f) => t + SCORE_WEIGHTS[f.severity], 0))
    expect(result.summary.score.value).toBe(expected)
    expect(result.summary.counts.medium).toBe(result.findings.filter(f => f.severity === 'medium').length)
    expect(result.summary.uncertainty.join(' ')).toMatch(/not independently verified/)
  })

  it('assesses by severity and category spread', () => {
    const f = (severity: Finding['severity'], category: Finding['category']) => ({ severity, category }) as Finding
    const msg = message(LEGITIMATE)
    expect(assess([f('high', 'urls'), f('high', 'identity')], msg)).toBe('highly-suspicious')
    expect(assess([f('high', 'urls')], msg)).toBe('suspicious')
    expect(assess([f('medium', 'urls'), f('medium', 'identity')], msg)).toBe('suspicious')
    expect(assess([f('low', 'urls')], msg)).toBe('some-indicators')
    expect(assess([f('informational', 'urls')], msg)).toBe('no-significant-indicators')
  })
})

describe('mapMitre', () => {
  it('never maps on authentication failures alone', () => {
    const result = analyseMessage(message(LEGITIMATE.replace('dmarc=pass', 'dmarc=fail').replace('spf=pass', 'spf=fail')), trusted())
    expect(ruleIds(result.findings)).toContain('auth.dmarc-fail')
    expect(mapMitre(result.findings, result)).toEqual([])
  })

  it('maps spearphishing link and domain acquisition with caveats', () => {
    const msg = withBody(LEGITIMATE, { html: '<a href="https://n0rthwind-bank.example/login">https://www.northwind-bank.example/</a>' })
    const result = analyseMessage(msg, trusted())
    const ids = result.mitre.map(m => m.techniqueId)
    expect(ids).toEqual(expect.arrayContaining(['T1566', 'T1566.002', 'T1583.001', 'T1589']))
    for (const mapping of result.mitre) {
      expect(mapping.caveat).toMatch(/not proof/)
      expect(mapping.url).toMatch(/^https:\/\/attack\.mitre\.org\/techniques\/T\d{4}\//)
      expect(mapping.evidence.length).toBeGreaterThan(0)
    }
  })
})

describe('applyVerification', () => {
  const msg = message(PHISH)
  const verification: IndependentVerification = {
    performedAt: '2025-04-01T12:05:00.000Z',
    resolver: 'doh.example',
    spf: verifiedEntry('spf', 'fail', 'n0rthwind-bank.example'),
    dkim: [],
    dmarc: verifiedEntry('dmarc', 'fail', 'n0rthwind-bank.example'),
    policy: { recordDomain: '_dmarc.n0rthwind-bank.example', record: 'v=DMARC1; p=reject', tags: { v: 'DMARC1', p: 'reject' }, policy: 'reject', adkim: 'relaxed', aspf: 'relaxed', testing: false, problems: [] },
    organizationalDomain: { domain: 'n0rthwind-bank.example', method: 'dns-tree-walk' },
    queries: [],
    errors: ['DKIM key lookup timed out'],
  }

  it('adds verified findings, recomputes alignment and is idempotent', () => {
    const base = analyseMessage(msg, OPTIONS)
    const verified = applyVerification(base, verification, msg)
    const ids = ruleIds(verified.findings)
    expect(ids).toEqual(expect.arrayContaining(['auth.verified-spf-fail', 'auth.verified-dmarc-fail', 'auth.verification-inconclusive']))
    expect(ids).not.toContain('auth.untrusted-reporter')
    expect(ids).not.toContain('auth.dmarc-fail')
    expect(verified.authentication.alignment.organizationalDomainMethod).toBe('dns-tree-walk')
    expect(verified.authentication.verification).toBe(verification)
    expect(verified.missingChecks.map(c => c.check)).not.toContain('Independent SPF, DKIM and DMARC verification')
    const again = applyVerification(verified, verification, msg)
    expect(JSON.stringify(again.findings)).toBe(JSON.stringify(verified.findings))
    // Works without the original message too.
    expect(ruleIds(applyVerification(base, verification).findings)).toContain('auth.verified-dmarc-fail')
  })

  it('lowers a verified DMARC failure when the policy is in testing mode', () => {
    const base = analyseMessage(msg, OPTIONS)
    const testing = applyVerification(base, { ...verification, policy: { ...verification.policy!, testing: true } }, msg)
    expect(testing.findings.find(f => f.ruleId === 'auth.verified-dmarc-fail')?.severity).toBe('medium')
  })
})
