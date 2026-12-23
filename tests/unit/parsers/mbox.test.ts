import { describe, expect, it } from 'vitest'
import { parseSource } from '../../../src/core/email/parsers'
import { indexMbox, unescapeFromLines } from '../../../src/core/email/parsers/mbox'
import { byteSourceFromBytes, DEFAULT_LIMITS } from '../../../src/core/email/parsers/types'

const enc = (text: string) => new TextEncoder().encode(text)

function message(n: number, body: string): string {
  return [
    `From sender${n}@example.net Fri Mar  ${n} 10:00:00 2024`,
    `From: Sender ${n} <sender${n}@example.net>`,
    'To: bob@example.org',
    `Subject: Message ${n}`,
    `Date: Fri, ${n} Mar 2024 10:00:00 +0000`,
    `Message-ID: <m${n}@example.net>`,
    '',
    body,
    '',
  ].join('\n')
}

const MBOX = message(1, 'First body') + message(2, 'Line one\n>From the start of a line\n>>From quoted twice') + message(3, 'Third body')

describe('MBOX parser', () => {
  it('indexes messages by envelope lines and lists previews', async () => {
    const outcome = await parseSource(byteSourceFromBytes(enc(MBOX), 'box.mbox'), { limits: DEFAULT_LIMITS })
    expect(outcome.format).toBe('mbox')
    expect(outcome.entries).toHaveLength(3)
    expect(outcome.entries.map(entry => entry.subject)).toEqual(['Message 1', 'Message 2', 'Message 3'])
    expect(outcome.entries[1].from).toContain('sender2@example.net')
    expect(outcome.selectedEntry).toBe(0)
    expect(outcome.messages[0].subject).toBe('Message 1')
    expect(outcome.messages[0].source.container).toMatchObject({ index: 0, total: 3 })
  })

  it('parses a selected entry and unescapes >From lines', async () => {
    const outcome = await parseSource(byteSourceFromBytes(enc(MBOX)), { limits: DEFAULT_LIMITS, entryPosition: 1 })
    expect(outcome.selectedEntry).toBe(1)
    const parsed = outcome.messages[0]
    expect(parsed.subject).toBe('Message 2')
    expect(parsed.body.text).toContain('\nFrom the start of a line')
    expect(parsed.body.text).toContain('\n>From quoted twice')
    expect(parsed.warnings.concat(outcome.warnings).map(w => w.code)).toContain('mbox.from-unescaped')
  })

  it('reports an out-of-range entry clearly', async () => {
    const outcome = await parseSource(byteSourceFromBytes(enc(MBOX)), { limits: DEFAULT_LIMITS, entryPosition: 7 })
    expect(outcome.errors.map(e => e.code)).toContain('container.entry-out-of-range')
  })

  it('caps the number of indexed messages', async () => {
    const index = await indexMbox(byteSourceFromBytes(enc(MBOX)), { ...DEFAULT_LIMITS, maxMessages: 2 })
    expect(index.entries).toHaveLength(2)
    expect(index.truncated).toBe(true)
    const outcome = await parseSource(byteSourceFromBytes(enc(MBOX)), { limits: { ...DEFAULT_LIMITS, maxMessages: 2 } })
    expect(outcome.limitsReached.map(item => item.limit)).toContain('maxMessages')
  })

  it('finds separators across chunk boundaries in large files', async () => {
    const big = message(1, 'x'.repeat(1024 * 1024 + 50)) + message(2, 'second')
    const index = await indexMbox(byteSourceFromBytes(enc(big)), DEFAULT_LIMITS)
    expect(index.entries).toHaveLength(2)
  })

  it('unescapes mboxrd quoting by one level only', () => {
    const { bytes, count } = unescapeFromLines(enc('>From a\n>>From b\nx >From c\n'))
    expect(new TextDecoder().decode(bytes)).toBe('From a\n>From b\nx >From c\n')
    expect(count).toBe(2)
  })
})
