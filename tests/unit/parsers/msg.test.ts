import { describe, expect, it } from 'vitest'
import { parseSource } from '../../../src/core/email/parsers'
import { CfbReader } from '../../../src/core/email/parsers/cfb'
import { byteSourceFromBytes, DEFAULT_LIMITS, ParseError } from '../../../src/core/email/parsers/types'
import { buildCfb, buildMsg } from '../../fixtures/builders/cfb'
import type { MsgProps } from '../../fixtures/builders/cfb'

const TRANSPORT = [
  'Received: from mx.example.net (mx.example.net [192.0.2.10]) by mail.example.org; Fri, 1 Mar 2024 10:00:02 +0000',
  'Authentication-Results: mail.example.org; spf=pass smtp.mailfrom=example.net',
  'From: Alice <alice@example.net>',
  'To: bob@example.org',
  'Subject: Invoice',
  'Date: Fri, 1 Mar 2024 10:00:00 +0000',
  'Message-ID: <inv1@example.net>',
  '',
  '',
].join('\r\n')

const BASE_PROPS: MsgProps = {
  0x001a: { type: 0x1f, value: 'IPM.Note' },
  0x0037: { type: 0x1f, value: 'Invoice' },
  0x0c1a: { type: 0x1f, value: 'Alice' },
  0x0c1f: { type: 0x1f, value: 'alice@example.net' },
  0x0c1e: { type: 0x1f, value: 'SMTP' },
  0x0e04: { type: 0x1f, value: 'Bob' },
  0x0039: { type: 0x40, value: new Date('2024-03-01T10:00:00Z') },
  0x1000: { type: 0x1f, value: 'Please pay the invoice at https://pay.example.net/' },
}

const ATTACHMENT: MsgProps = {
  0x3707: { type: 0x1f, value: 'invoice.pdf.exe' },
  0x3704: { type: 0x1f, value: 'invoice.exe' },
  0x370e: { type: 0x1f, value: 'application/octet-stream' },
  0x3705: { type: 0x03, value: 1 },
  0x0e20: { type: 0x03, value: 4096 },
  0x3701: { type: 0x102, value: new Uint8Array(300) },
}

const RECIPIENT: MsgProps = {
  0x3001: { type: 0x1f, value: 'Bob' },
  0x39fe: { type: 0x1f, value: 'bob@example.org' },
  0x0c15: { type: 0x03, value: 1 },
}

async function parse(bytes: Uint8Array, filename = 'mail.msg') {
  return parseSource(byteSourceFromBytes(bytes, filename), { limits: DEFAULT_LIMITS, filename })
}

describe('MSG parser', () => {
  it('uses PR_TRANSPORT_MESSAGE_HEADERS when present', async () => {
    const bytes = buildMsg({ props: { ...BASE_PROPS, 0x007d: { type: 0x1f, value: TRANSPORT } }, recipients: [RECIPIENT], attachments: [ATTACHMENT] })
    const outcome = await parse(bytes)
    expect(outcome.format).toBe('msg')
    expect(outcome.status).toBe('success')
    const message = outcome.messages[0]
    expect(message.capabilities.completeHeaders).toBe(true)
    expect(message.headers.map(h => h.key)).toEqual(['received', 'authentication-results', 'from', 'to', 'subject', 'date', 'message-id'])
    expect(message.messageId).toBe('<inv1@example.net>')
    expect(message.body.text).toContain('https://pay.example.net/')
    expect(message.attachments).toHaveLength(1)
    expect(message.attachments[0]).toMatchObject({ filename: 'invoice.pdf.exe', mimeType: 'application/octet-stream', size: 300 })
    expect(message.capabilities.rawBody).toBe(false)
  })

  it('synthesises headers from properties and warns when transport headers are absent', async () => {
    const outcome = await parse(buildMsg({ props: BASE_PROPS, recipients: [RECIPIENT] }))
    const message = outcome.messages[0]
    expect(message.capabilities.completeHeaders).toBe(false)
    expect(message.subject).toBe('Invoice')
    expect(message.from[0].address).toBe('alice@example.net')
    expect(message.to[0].address).toBe('bob@example.org')
    expect(message.date?.iso).toBe('2024-03-01T10:00:00.000Z')
    expect(message.headers.every(h => h.anomalies.length > 0)).toBe(true)
    expect(outcome.warnings.concat(message.warnings).map(w => w.code)).toContain('mapi.no-transport-headers')
  })

  it('reads ANSI (PT_STRING8) properties and large streams stored in regular sectors', async () => {
    const body = 'Long body line. '.repeat(400)
    const outcome = await parse(buildMsg({ props: { 0x0037: { type: 0x1e, value: 'Plain subject' }, 0x1000: { type: 0x1f, value: body } } }))
    expect(outcome.messages[0].subject).toBe('Plain subject')
    expect(outcome.messages[0].body.text).toBe(body)
  })

  it('rejects a compound file that is not an Outlook message', async () => {
    const outcome = await parse(buildCfb({ children: [{ name: 'WordDocument', data: new Uint8Array(100) }] }), 'doc.msg')
    expect(outcome.status).toBe('failed')
    expect(outcome.errors.map(e => e.code)).toContain('msg.not-outlook')
  })

  it('fails cleanly on truncated or corrupt compound files', async () => {
    const bytes = buildMsg({ props: { ...BASE_PROPS, 0x007d: { type: 0x1f, value: TRANSPORT } } })
    const truncated = await parse(bytes.slice(0, 1024))
    expect(truncated.status).toBe('failed')
    expect(truncated.errors[0].code).toMatch(/^cfb\./)

    const corrupt = bytes.slice()
    new DataView(corrupt.buffer).setUint32(0x30, 0x7ffffff0, true)
    const result = await parse(corrupt)
    expect(result.status).toBe('failed')
    expect(result.errors[0].message.length).toBeGreaterThan(10)
  })

  it('detects FAT chain loops', () => {
    const bytes = buildMsg({ props: { 0x1000: { type: 0x1f, value: 'x'.repeat(5000) } } })
    const view = new DataView(bytes.buffer)
    const fatStart = 512
    for (let i = 0; i < 128; i++) {
      const next = view.getUint32(fatStart + i * 4, true)
      if (next < 0xfffffffa && next > i) view.setUint32(fatStart + next * 4, i, true)
    }
    expect(() => {
      const reader = new CfbReader(bytes)
      for (const entry of reader.entries) if (entry.type === 2) reader.read(entry)
    }).toThrow(ParseError)
  })
})
