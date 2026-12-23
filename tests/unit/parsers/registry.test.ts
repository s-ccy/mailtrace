import { describe, expect, it } from 'vitest'
import { getAdapter, PARSER_ADAPTERS, parseSource, SUPPORT_MATRIX } from '../../../src/core/email/parsers'
import { byteSourceFromBytes, DEFAULT_LIMITS } from '../../../src/core/email/parsers/types'
import type { ByteSource } from '../../../src/core/email/parsers/types'

describe('parser registry', () => {
  it('describes every format honestly in the support matrix', () => {
    expect(SUPPORT_MATRIX.map(row => row.format)).toEqual(['raw-headers', 'eml', 'mbox', 'msg', 'pst', 'ost'])
    const level = Object.fromEntries(SUPPORT_MATRIX.map(row => [row.format, row.supportLevel]))
    expect(level).toMatchObject({ 'raw-headers': 'full', eml: 'full', mbox: 'full', msg: 'partial', pst: 'best-effort', ost: 'best-effort' })
    for (const row of SUPPORT_MATRIX) {
      expect(row.extracts.length).toBeGreaterThan(0)
      expect(row.limitations.length).toBeGreaterThan(0)
    }
    expect(SUPPORT_MATRIX.filter(row => row.dkimVerifiable).map(row => row.format)).toEqual(['eml', 'mbox'])
    expect(getAdapter('msg')).toBe(PARSER_ADAPTERS[3])
    expect(getAdapter('unknown')).toBeUndefined()
  })

  it('returns a failed outcome with an explanation for unknown content', async () => {
    const outcome = await parseSource(byteSourceFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), 'photo.eml'), { limits: DEFAULT_LIMITS, filename: 'photo.eml' })
    expect(outcome.status).toBe('failed')
    expect(outcome.errors[0].code).toBe('detect.unknown-format')
    expect(outcome.errors[0].message).toMatch(/Supported inputs/)
  })

  it('stops parsing at maxParseMs even when a read never completes', async () => {
    const head = new TextEncoder().encode('From: a@b.c\r\nDate: Fri, 1 Mar 2024 10:00:00 +0000\r\n\r\nbody\r\n')
    let reads = 0
    const stalled: ByteSource = {
      size: head.length,
      read: async (offset, length) => {
        reads++
        if (reads === 1) return head.subarray(offset, offset + length)
        return new Promise<Uint8Array>(() => undefined)
      },
    }
    const outcome = await parseSource(stalled, { limits: { ...DEFAULT_LIMITS, maxParseMs: 50 } })
    expect(outcome.status).toBe('failed')
    expect(outcome.limitsReached.map(item => item.limit)).toContain('maxParseMs')
  })

  it('reports cancellation through the signal', async () => {
    const controller = new AbortController()
    controller.abort()
    const outcome = await parseSource(byteSourceFromBytes(new TextEncoder().encode('From: a@b.c\n\nx')), { limits: DEFAULT_LIMITS, signal: controller.signal })
    expect(outcome.errors.map(e => e.code)).toContain('cancelled')
  })
})
