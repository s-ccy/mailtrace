// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { DEFAULT_TRUST_BOUNDARY } from '../../src/core/analysis/types'
import { getSample, SAMPLES } from '../../src/content/sample-emails'
import { SAMPLE_IDS } from '../../src/content/types'
import { ALL_CHAPTERS } from '../../src/content/learning-paths'
import { createMockResolver } from '../../src/core/dns/mock'
import { DKIM_SAMPLE_DNS } from '../../src/core/dns/sampleRecords'
import { DEFAULT_LIMITS } from '../../src/core/email/parsers/types'
import { createInlineAnalysisService } from '../../src/services/analysisService'

describe('sample library', () => {
  it('resolves the former invoice link and rejects unknown identifiers', () => {
    expect(getSample('invoice')?.id).toBe('reply-to-mismatch')
    expect(getSample('not-a-sample')).toBeUndefined()
  })

  it('provides distinct samples for every published sample ID and lesson link', () => {
    expect(SAMPLES.length).toBeGreaterThanOrEqual(20)
    expect(new Set(SAMPLES.map(sample => sample.id)).size).toBe(SAMPLES.length)
    expect(new Set(SAMPLES.map(sample => sample.id))).toEqual(new Set(SAMPLE_IDS))
    for (const chapter of ALL_CHAPTERS) {
      for (const link of [chapter.exercise.analyserLink, ...chapter.analyserLinks]) {
        if (link?.sampleId) expect(getSample(link.sampleId), `${chapter.id}: ${link.sampleId}`).toBeDefined()
      }
    }
  })

  it('uses fictional domains and reserved address ranges in sample messages', () => {
    for (const sample of SAMPLES) {
      expect(sample.fictional).toBe(true)
      const domains = [...sample.raw.matchAll(/@[a-z0-9.-]+\.[a-z]{2,}/gi)].map(match => match[0].slice(1).toLowerCase())
      for (const domain of domains) {
        expect(domain === 'example.com' || domain === 'example.net' || domain === 'example.org' || domain.endsWith('.example') || domain.endsWith('.example.com') || domain.endsWith('.example.net') || domain.endsWith('.example.org'), `${sample.id}: ${domain}`).toBe(true)
      }
      const urls = [...sample.raw.matchAll(/https?:\/\/[^\s<>"']+/gi)].map(match => new URL(match[0]))
      for (const url of urls) {
        expect(url.hostname.endsWith('.example') || url.hostname === '192.0.2.80', `${sample.id}: ${url.hostname}`).toBe(true)
      }
      const addresses = sample.raw.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? []
      for (const address of addresses) {
        expect(/^(?:192\.0\.2|198\.51\.100|203\.0\.113|10\.0\.0)\.\d{1,3}$/.test(address), `${sample.id}: ${address}`).toBe(true)
      }
    }
  })

  it.each(SAMPLES)('parses and analyses $id', async sample => {
    const service = createInlineAnalysisService()
    const outcome = await service.parseText(sample.raw, sample.name, DEFAULT_LIMITS)
    expect(outcome.status).not.toBe('failed')
    expect(outcome.messages).toHaveLength(1)
    const result = await service.analyse(outcome.messages[0], {
      trustBoundary: DEFAULT_TRUST_BOUNDARY,
      maxUrls: DEFAULT_LIMITS.maxUrls,
    })
    const ruleIds = result.findings.map(finding => finding.ruleId)
    for (const id of sample.expected.findings) expect(ruleIds).toContain(id)
    for (const id of sample.expected.absentFindings) expect(ruleIds).not.toContain(id)
    if (sample.expected.hopCount !== undefined) expect(result.routing.hops).toHaveLength(sample.expected.hopCount)
    if (sample.expected.minUrls !== undefined) expect(result.urls.urls.length).toBeGreaterThanOrEqual(sample.expected.minUrls)
    for (const protocol of ['spf', 'dkim', 'dmarc'] as const) {
      const expected = sample.expected.reportedAuth?.[protocol]
      if (expected) expect(result.authentication[protocol]).toContainEqual(expect.objectContaining({ result: expected, sourceType: 'reported' }))
    }
    expect(sample.expected.assessments).toContain(result.summary.assessment)
  })

  it.each([
    ['forwarded-spf', 'pass'],
    ['dkim-fail', 'fail'],
  ] as const)('checks the %s signature against the offline demonstration records', async (id, expected) => {
    const sample = getSample(id)!
    const service = createInlineAnalysisService()
    const outcome = await service.parseText(sample.raw, sample.name, DEFAULT_LIMITS)
    const message = outcome.messages[0]
    const analysis = await service.analyse(message, { trustBoundary: DEFAULT_TRUST_BOUNDARY, maxUrls: DEFAULT_LIMITS.maxUrls })
    const { verification } = await service.verifyOnline(message, analysis, createMockResolver(DKIM_SAMPLE_DNS))
    expect(verification.dkim).toContainEqual(expect.objectContaining({ result: expected, sourceType: 'independently-verified', online: false }))
  })
})
