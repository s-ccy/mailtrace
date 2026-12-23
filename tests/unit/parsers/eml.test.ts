import { describe, expect, it } from 'vitest'
import { parseSource } from '../../../src/core/email/parsers'
import { byteSourceFromBytes, DEFAULT_LIMITS } from '../../../src/core/email/parsers/types'

const enc = (text: string) => new TextEncoder().encode(text)

const MULTIPART_EML = [
  'Return-Path: <bounce@example.net>',
  'Received: from mx.example.net (mx.example.net [192.0.2.10])',
  '\tby mail.example.org; Fri, 1 Mar 2024 10:00:02 +0000',
  'DKIM-Signature: v=1; a=rsa-sha256; d=example.net; s=sel;',
  '\th=from:subject; bh=abc=; b=def=',
  'From: =?UTF-8?B?w4lsaXNl?= <elise@example.net>',
  'To: bob@example.org',
  'Subject: =?UTF-8?Q?Caf=C3=A9_menu?=',
  'Date: Fri, 1 Mar 2024 10:00:00 +0000',
  'Message-ID: <m2@example.net>',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="BOUNDARY"',
  '',
  'Preamble',
  '--BOUNDARY',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'See the attached menu at https://example.net/menu',
  '--BOUNDARY',
  'Content-Type: application/pdf; name="menu.pdf"',
  'Content-Disposition: attachment; filename="menu.pdf"',
  'Content-Transfer-Encoding: base64',
  '',
  'JVBERi0xLjQKJcfsj6IKMSAwIG9iago8PD4+CmVuZG9iagp0cmFpbGVyCjw8Pj4KJSVFT0YK',
  '--BOUNDARY--',
  '',
].join('\r\n')

describe('EML parser', () => {
  it('parses MIME structure, encoded words, folded headers and attachment metadata', async () => {
    const outcome = await parseSource(byteSourceFromBytes(enc(MULTIPART_EML), 'menu.eml'), { limits: DEFAULT_LIMITS, filename: 'menu.eml' })
    expect(outcome.status).toBe('success')
    expect(outcome.format).toBe('eml')
    const message = outcome.messages[0]
    expect(message.subject).toBe('Café menu')
    expect(message.from[0].displayName).toBe('Élise')
    expect(message.headers.map(h => h.key).slice(0, 4)).toEqual(['return-path', 'received', 'dkim-signature', 'from'])
    expect(message.headers[2].raw).toContain('\r\n\th=from:subject')
    expect(message.capabilities.completeHeaders).toBe(true)
    expect(message.body.text).toContain('https://example.net/menu')
    expect(message.attachments).toHaveLength(1)
    expect(message.attachments[0]).toMatchObject({ filename: 'menu.pdf', mimeType: 'application/pdf' })
    expect(message.attachments[0].size).toBeGreaterThan(0)
    expect(message.mime.length).toBeGreaterThanOrEqual(3)
    expect(message.rawBody?.startsWith('Preamble\r\n--BOUNDARY')).toBe(true)
    expect(message.rawBody?.endsWith('--BOUNDARY--\r\n')).toBe(true)
  })

  it('keeps rawBody as the exact latin1 bytes after the separator', async () => {
    const bytes = new Uint8Array([...enc('From: a@b.c\r\nDate: Fri, 1 Mar 2024 10:00:00 +0000\r\n\r\n'), 0xe9, 0x0d, 0x0a])
    const outcome = await parseSource(byteSourceFromBytes(bytes), { limits: DEFAULT_LIMITS })
    expect(outcome.messages[0].rawBody).toBe('\u00e9\r\n')
  })

  it('applies body and attachment limits with explicit notices', async () => {
    const limits = { ...DEFAULT_LIMITS, maxBodyChars: 10, maxAttachments: 0 }
    const outcome = await parseSource(byteSourceFromBytes(enc(MULTIPART_EML)), { limits })
    expect(outcome.status).toBe('partial')
    const reached = outcome.limitsReached.map(item => item.limit)
    expect(reached).toContain('maxBodyChars')
    expect(reached).toContain('maxAttachments')
    expect(outcome.messages[0].body.truncated).toBe(true)
    expect(outcome.messages[0].attachments).toHaveLength(0)
  })

  it('refuses files larger than the message limit', async () => {
    const outcome = await parseSource(byteSourceFromBytes(enc(MULTIPART_EML)), { limits: { ...DEFAULT_LIMITS, maxMessageBytes: 100 } })
    expect(outcome.status).toBe('failed')
    expect(outcome.limitsReached[0].limit).toBe('maxMessageBytes')
  })
})
