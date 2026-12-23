import { describe, expect, it } from 'vitest'
import { analyseMessage } from '../../../src/core/analysis'
import { REPORT_FORMAT_VERSION, buildHtmlReport, buildJsonReport } from '../../../src/core/reporting'
import { LEGITIMATE, trusted, withBody } from '../analysis/helpers'

const HEADERS = LEGITIMATE
  .replace('Subject: Your statement is ready', 'Subject: <script>alert("x")</script> statement')
  .replace('From: Northwind Bank <alerts@northwind-bank.example>', 'From: "<img src=x onerror=alert(1)>" <alerts@northwind-bank.example>')
const msg = withBody(HEADERS, { text: 'Secret body https://portal.example.com/login?token=SECRET123 contact jane.doe@example.net', html: '<a href="https://portal.example.com/login?token=SECRET123">click</a>' })
const result = analyseMessage(msg, trusted())

describe('buildJsonReport', () => {
  it('minimises sensitive data by default', () => {
    const json = buildJsonReport(result, msg, { includeSensitive: false, appVersion: '0.1.0' })
    const report = JSON.parse(json)
    expect(report.reportFormatVersion).toBe(REPORT_FORMAT_VERSION)
    expect(report.includesSensitiveData).toBe(false)
    expect(report.generatedAt).toBe(result.analysedAt)
    expect(report.message).toBeUndefined()
    expect(json).not.toContain('SECRET123')
    expect(json).not.toContain('jane.doe@')
    expect(json).toContain('j***@example.net')
    expect(json).not.toContain('statement is ready')
    expect(json).not.toContain('<script>alert')
    expect(json).not.toContain('Secret body')
    expect(report.analysis.overview.subject).toBe('[omitted]')
    expect(report.disclaimer).toMatch(/not a verdict/)
  })

  it('includes raw data only when requested', () => {
    const json = buildJsonReport(result, msg, { includeSensitive: true })
    const report = JSON.parse(json)
    expect(report.message.rawHeaders).toContain('Subject:')
    expect(json).toContain('SECRET123')
    expect(json).toContain('jane.doe@example.net')
  })

  it('is deterministic', () => {
    expect(buildJsonReport(result, msg, { includeSensitive: false })).toBe(buildJsonReport(result, msg, { includeSensitive: false }))
  })
})

describe('buildHtmlReport', () => {
  it('is self-contained, script-free and escapes every value', () => {
    for (const includeSensitive of [false, true]) {
      const html = buildHtmlReport(result, msg, { includeSensitive })
      expect(html.startsWith('<!DOCTYPE html>')).toBe(true)
      expect(html).not.toMatch(/<script/i)
      expect(html).not.toMatch(/<img/i)
      expect(html).not.toMatch(/<[^>]*\sonerror=/i)
      expect(html).not.toMatch(/<link|@import|url\(/i)
      expect(html).not.toMatch(/(?:src|href)\s*=\s*["']?https?:/i)
      expect(html).toContain("default-src 'none'")
      expect(html).toMatch(/Disclaimer/)
      expect(html).toMatch(/@media print/)
    }
    const sensitive = buildHtmlReport(result, msg, { includeSensitive: true })
    expect(sensitive).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;')
    expect(sensitive).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('redacts addresses and URL queries by default', () => {
    const html = buildHtmlReport(result, msg, { includeSensitive: false })
    expect(html).not.toContain('SECRET123')
    expect(html).not.toContain('jane.doe@')
    expect(html).toContain('[query removed]')
    expect(html).not.toContain('Secret body')
  })
})
