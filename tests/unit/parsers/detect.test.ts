import { describe, expect, it } from 'vitest'
import { detectFormat, detectFromHead } from '../../../src/core/email/parsers'
import { byteSourceFromBytes } from '../../../src/core/email/parsers/types'
import { buildCfb, buildMsg } from '../../fixtures/builders/cfb'

const enc = (text: string) => new TextEncoder().encode(text)

function pstHead(client: string, version: number): Uint8Array {
  const head = new Uint8Array(564)
  head.set([0x21, 0x42, 0x44, 0x4e])
  head[8] = client.charCodeAt(0)
  head[9] = client.charCodeAt(1)
  head[10] = version
  head[512] = 0x80
  return head
}

describe('detectFormat (content signatures)', () => {
  it('identifies PST, OST and ambiguous SM/36 by header fields', () => {
    expect(detectFromHead(pstHead('SM', 23)).format).toBe('pst')
    expect(detectFromHead(pstHead('SM', 14)).reason).toMatch(/ANSI/)
    const ost = detectFromHead(pstHead('SO', 36))
    expect(ost.format).toBe('ost')
    expect(ost.confidence).toBe('high')
    const ambiguous = detectFromHead(pstHead('SM', 36))
    expect(ambiguous.format).toBe('ost')
    expect(ambiguous.confidence).toBe('medium')
    expect(ambiguous.reason).toMatch(/ambiguous/)
    expect(detectFromHead(pstHead('AB', 23)).format).toBe('unknown')
  })

  it('identifies MSG by CFB magic plus Outlook streams, and flags other OLE files', () => {
    const msg = buildMsg({ props: { 0x0037: { type: 0x1f, value: 'Hi' } } })
    expect(detectFromHead(msg).format).toBe('msg')
    expect(detectFromHead(msg).confidence).toBe('high')
    const other = buildCfb({ children: [{ name: 'WordDocument', data: new Uint8Array(10) }] })
    const result = detectFromHead(other)
    expect(result.confidence).toBe('low')
    expect(result.reason).toMatch(/another Office document/)
  })

  it('identifies MBOX and EML / raw headers from text', () => {
    expect(detectFromHead(enc('From alice@example.com Fri Mar  1 10:00:00 2024\nFrom: a@b.c\n\nhi\n')).format).toBe('mbox')
    expect(detectFromHead(enc('Received: from x by y; Fri, 1 Mar 2024 10:00:00 +0000\nFrom: a@b.c\nSubject: x\n\nbody\n')).format).toBe('eml')
  })

  it('warns when the extension does not match the content', async () => {
    const detection = await detectFormat(byteSourceFromBytes(enc('From: a@b.c\nSubject: x\nDate: Fri, 1 Mar 2024 10:00:00 +0000\n\nbody\n')), 'invoice.pdf.msg')
    expect(detection.format).toBe('eml')
    expect(detection.warnings.map(w => w.code)).toContain('detect.extension-mismatch')
  })

  it('explains unknown content', async () => {
    const detection = await detectFormat(byteSourceFromBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0, 1, 2, 3])), 'x.pdf')
    expect(detection.format).toBe('unknown')
    expect(detection.reason.length).toBeGreaterThan(10)
  })
})
