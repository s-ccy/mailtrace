// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { DEFAULT_TRUST_BOUNDARY } from '../../src/core/analysis/types'
import { createMockResolver } from '../../src/core/dns/mock'
import { DKIM_SAMPLE_DNS, DKIM_SAMPLE_MESSAGE } from '../../src/core/dns/sampleRecords'
import { DEFAULT_LIMITS } from '../../src/core/email/parsers/types'
import { buildJsonReport } from '../../src/core/reporting'
import { createInlineAnalysisService } from '../../src/services/analysisService'

describe('offline investigation workflow', () => {
  it('imports original EML bytes, verifies DKIM locally and exports without message content by default', async () => {
    const service = createInlineAnalysisService()
    const file = new File([DKIM_SAMPLE_MESSAGE], 'signed-training-message.eml', { type: 'message/rfc822' })
    const parsed = await service.parseFile(file, DEFAULT_LIMITS)
    expect(parsed.format).toBe('eml')
    expect(parsed.messages).toHaveLength(1)
    const [message] = parsed.messages
    const analysis = await service.analyse(message, {
      trustBoundary: DEFAULT_TRUST_BOUNDARY,
      maxUrls: DEFAULT_LIMITS.maxUrls,
    })
    expect(analysis.authentication.dkimSignatures).toHaveLength(1)
    expect(analysis.authentication.verification).toBeUndefined()

    const { verification, result } = await service.verifyOnline(message, analysis, createMockResolver(DKIM_SAMPLE_DNS))
    expect(verification.dkim).toContainEqual(expect.objectContaining({
      result: 'pass',
      sourceType: 'independently-verified',
      online: false,
    }))
    expect(result.authentication.verification).toEqual(verification)

    const report = JSON.parse(buildJsonReport(result, message, { includeSensitive: false }))
    expect(report.includesSensitiveData).toBe(false)
    expect(report.message).toBeUndefined()
    expect(JSON.stringify(report)).not.toContain('signed-training-message.eml')
  })
})
