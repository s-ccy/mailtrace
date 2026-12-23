import { describe, expect, it } from 'vitest'
import { parseSource } from '../../../src/core/email/parsers'
import { cryptCyclic, cryptPermute } from '../../../src/core/email/parsers/pst/crypt'
import { byteSourceFromBytes, DEFAULT_LIMITS } from '../../../src/core/email/parsers/types'
import type { ResourceLimits } from '../../../src/core/email/parsers/types'
import { buildPst, simpleMessage } from '../../fixtures/builders/pst'
import type { PstBuildOptions, PstFolderSpec } from '../../fixtures/builders/pst'

const TRANSPORT = [
  'Received: from mx.example.net (mx.example.net [192.0.2.10]) by mail.example.org; Fri, 1 Mar 2024 10:00:02 +0000',
  'From: Alice <alice@example.net>',
  'To: bob@example.org',
  'Subject: Hello',
  'Date: Fri, 1 Mar 2024 10:00:00 +0000',
  'Message-ID: <h1@example.net>',
  '',
  '',
].join('\r\n')

const ATTACHMENT = {
  0x3707: { type: 0x1f, value: 'report.docm' },
  0x370e: { type: 0x1f, value: 'application/vnd.ms-word.document.macroEnabled.12' },
  0x0e20: { type: 0x03, value: 2048 },
  0x3705: { type: 0x03, value: 1 },
} as const

const FOLDERS: PstFolderSpec[] = [
  {
    name: 'Inbox',
    messages: [
      simpleMessage('Hello', { headers: TRANSPORT, body: 'Long body. '.repeat(1500), attachments: [ATTACHMENT] }),
      simpleMessage('No headers', { body: 'Synthesised' }),
    ],
    folders: [{ name: 'Archive', messages: [simpleMessage('Old one', { date: new Date('2020-01-02T03:04:05Z') })] }],
  },
  { name: 'Sent Items', messages: [] },
]

async function parse(options: Uint8Array | Partial<PstBuildOptions>, parseOptions: { entryPosition?: number; limits?: ResourceLimits; filename?: string } = {}) {
  const bytes = options instanceof Uint8Array ? options : await buildPst({ folders: FOLDERS, ...options })
  return parseSource(byteSourceFromBytes(bytes, parseOptions.filename ?? 'mail.pst'), { limits: parseOptions.limits ?? DEFAULT_LIMITS, filename: parseOptions.filename ?? 'mail.pst', entryPosition: parseOptions.entryPosition })
}

describe('PST block encodings', () => {
  it('permute decoding inverts encoding', () => {
    const data = new Uint8Array(256).map((_, i) => i)
    expect([...cryptPermute(cryptPermute(data, true))]).toEqual([...data])
    expect([...cryptPermute(data, true)]).not.toEqual([...data])
  })

  it('cyclic encoding is its own inverse for a given key', () => {
    const data = new Uint8Array(100).map((_, i) => (i * 7) & 0xff)
    const encoded = cryptCyclic(data, 0x12345678)
    expect([...encoded]).not.toEqual([...data])
    expect([...cryptCyclic(encoded, 0x12345678)]).toEqual([...data])
  })
})

describe('PST reader (Unicode, synthetic files from the test builder)', () => {
  for (const crypt of ['none', 'permute', 'cyclic'] as const) {
    it(`lists folders and messages and parses transport headers (crypt: ${crypt})`, async () => {
      const outcome = await parse({ crypt })
      expect(outcome.format).toBe('pst')
      expect(outcome.status).toBe('success')
      expect(outcome.folders).toEqual(['/Inbox', '/Inbox/Archive', '/Sent Items'])
      expect(outcome.entries.map(entry => `${entry.folderPath}|${entry.subject}`)).toEqual(['/Inbox|Hello', '/Inbox|No headers', '/Inbox/Archive|Old one'])
      expect(outcome.entries[2].date).toBe('2020-01-02T03:04:05.000Z')
      const message = outcome.messages[0]
      expect(message.capabilities.completeHeaders).toBe(true)
      expect(message.headers.map(h => h.key)).toEqual(['received', 'from', 'to', 'subject', 'date', 'message-id'])
      expect(message.body.text).toBe('Long body. '.repeat(1500))
      expect(message.attachments).toEqual([expect.objectContaining({ filename: 'report.docm', size: 2048 })])
      expect(message.source.container).toMatchObject({ index: 0, total: 3, folderPath: '/Inbox' })
      if (crypt !== 'none') expect(outcome.warnings.map(w => w.code)).toContain('pst.obfuscation')
    })
  }

  it('synthesises headers for a message without transport headers', async () => {
    const outcome = await parse({}, { entryPosition: 1 })
    expect(outcome.selectedEntry).toBe(1)
    const message = outcome.messages[0]
    expect(message.subject).toBe('No headers')
    expect(message.capabilities.completeHeaders).toBe(false)
    expect(message.from[0].address).toBe('alice@example.com')
    expect(outcome.warnings.concat(message.warnings).map(w => w.code)).toContain('mapi.no-transport-headers')
  })

  it('refuses password-protected files', async () => {
    const outcome = await parse({ password: 0x1234abcd })
    expect(outcome.status).toBe('failed')
    expect(outcome.errors[0].code).toBe('pst.password')
  })

  it('refuses EDP-protected files', async () => {
    const outcome = await parse({ cryptByte: 0x10 })
    expect(outcome.errors[0].code).toBe('pst.encrypted')
  })

  it('reports truncated files', async () => {
    const bytes = await buildPst({ folders: FOLDERS })
    const outcome = await parse(bytes.slice(0, Math.floor(bytes.length / 2)))
    expect(outcome.status).toBe('failed')
    expect(outcome.errors[0].code).toBe('pst.truncated')
  })

  it('reports corrupt B-tree pages without crashing', async () => {
    const bytes = await buildPst({ folders: FOLDERS })
    const nbtIb = Number(new DataView(bytes.buffer).getBigUint64(224, true))
    bytes[nbtIb + 496] = 0x00
    const outcome = await parse(bytes)
    expect(outcome.status).toBe('failed')
    expect(outcome.errors[0].code).toBe('pst.page-corrupt')
  })

  it('reports an out-of-range entry and missing message nodes', async () => {
    const outOfRange = await parse({}, { entryPosition: 9 })
    expect(outOfRange.errors.map(e => e.code)).toContain('container.entry-out-of-range')
    const missing = await parse({ omitMessageNodes: true })
    expect(missing.entries).toHaveLength(3)
    expect(missing.errors.map(e => e.code)).toContain('pst.message-missing')
  })

  it('caps the listing at maxMessages and truncates bodies at maxBodyChars', async () => {
    const outcome = await parse({}, { limits: { ...DEFAULT_LIMITS, maxMessages: 2, maxBodyChars: 100 } })
    expect(outcome.entries).toHaveLength(2)
    const limits = outcome.limitsReached.map(item => item.limit)
    expect(limits).toContain('maxMessages')
    expect(limits).toContain('maxBodyChars')
    expect(outcome.messages[0].body.text?.length).toBe(100)
  })

  it('refuses containers above maxContainerBytes', async () => {
    const outcome = await parse({}, { limits: { ...DEFAULT_LIMITS, maxContainerBytes: 1024 } })
    expect(outcome.limitsReached[0].limit).toBe('maxContainerBytes')
  })
})

describe('OST reader (synthetic files from the test builder)', () => {
  it('reports OST as a distinct format with the offline-cache explanation', async () => {
    const outcome = await parse({ client: 'SO' }, { filename: 'cache.ost' })
    expect(outcome.format).toBe('ost')
    expect(outcome.status).toBe('success')
    expect(outcome.warnings.map(w => w.code)).toContain('ost.offline-cache')
  })

  it('reads the 4 KiB-page layout (version 36)', async () => {
    const outcome = await parse({ variant: 'unicode-4k', client: 'SO' }, { filename: 'cache.ost' })
    expect(outcome.format).toBe('ost')
    expect(outcome.entries).toHaveLength(3)
    expect(outcome.messages[0].body.text).toBe('Long body. '.repeat(1500))
    expect(outcome.warnings.map(w => w.code)).toContain('pst.4k-layout')
  })

  it.runIf(typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined')('inflates zlib-compressed 4 KiB-page blocks', async () => {
    const outcome = await parse({ variant: 'unicode-4k', client: 'SO', compress: true, crypt: 'permute' }, { filename: 'cache.ost' })
    expect(outcome.status).toBe('success')
    expect(outcome.messages[0].headers).toHaveLength(6)
    expect(outcome.messages[0].body.text).toBe('Long body. '.repeat(1500))
    expect(outcome.warnings.map(w => w.code)).toContain('ost.compressed')
  })

  it('explains an OST whose message bodies are not cached', async () => {
    const outcome = await parse({ client: 'SO', omitMessageNodes: true }, { filename: 'cache.ost' })
    const error = outcome.errors.find(e => e.code === 'pst.message-missing')
    expect(error?.message).toMatch(/offline cache/)
  })
})
