import { describe, expect, it } from 'vitest'
import { parseTextInput } from '../../../src/core/email/parsers'
import { DEFAULT_LIMITS } from '../../../src/core/email/parsers/types'
import { validateHeaderText } from '../../../src/core/email/validation'

const HEADERS = [
  'Received: from mx.example.net (mx.example.net [192.0.2.10])',
  '\tby mail.example.org with ESMTPS id abc123;',
  '\tFri, 1 Mar 2024 10:00:02 +0000',
  'From: Alice <alice@example.net>',
  'To: bob@example.org',
  'Subject: Quarterly',
  '  report',
  'Date: Fri, 1 Mar 2024 10:00:00 +0000',
  'Message-ID: <m1@example.net>',
].join('\r\n')

describe('validateHeaderText', () => {
  it('rejects empty, binary, HTML and header-less input with user-facing messages', () => {
    expect(validateHeaderText('   \n', DEFAULT_LIMITS).problems[0]).toMatch(/Nothing to analyse/)
    expect(validateHeaderText('abc\u0000\u0001\u0002def', DEFAULT_LIMITS).problems[0]).toMatch(/binary data/)
    expect(validateHeaderText('<html>\n<body>\n<div>Hi</div>\n</body></html>', DEFAULT_LIMITS).problems[0]).toMatch(/HTML/)
    expect(validateHeaderText('just some words\nand more words', DEFAULT_LIMITS).problems[0]).toMatch(/No email header fields/)
  })

  it('rejects oversized input and header blocks', () => {
    const limits = { ...DEFAULT_LIMITS, maxMessageBytes: 100 }
    expect(validateHeaderText(`${HEADERS}\r\n`.repeat(3), limits).problems[0]).toMatch(/exceeds/)
    const headerLimit = { ...DEFAULT_LIMITS, maxHeaderBytes: 50 }
    expect(validateHeaderText(HEADERS, headerLimit).problems[0]).toMatch(/header limit/)
  })

  it('warns about a missing blank line, truncation and partial headers', () => {
    const missingBlank = validateHeaderText('From: a@b.c\nSubject: hi\nThis is body text\nwith no separator\nat all', DEFAULT_LIMITS)
    expect(missingBlank.valid).toBe(true)
    expect(missingBlank.warnings.map(w => w.code)).toContain('input.missing-blank-line')
    const truncated = validateHeaderText('From: a@b.c\nDate: Fri, 1 Mar 2024 10:00:00 +0000\nTo: x@y.z,', DEFAULT_LIMITS)
    expect(truncated.warnings.map(w => w.code)).toContain('input.possibly-truncated')
    expect(validateHeaderText('Subject: x', DEFAULT_LIMITS).warnings.map(w => w.code)).toContain('input.partial-headers')
  })
})

describe('parseTextInput', () => {
  it('parses a header block preserving order, folding and raw text', async () => {
    const outcome = await parseTextInput(HEADERS, { limits: DEFAULT_LIMITS, label: 'paste' })
    expect(outcome.status).toBe('success')
    expect(outcome.format).toBe('raw-headers')
    const message = outcome.messages[0]
    expect(message.headers.map(h => h.key)).toEqual(['received', 'from', 'to', 'subject', 'date', 'message-id'])
    expect(message.subject).toBe('Quarterly report')
    expect(message.headers[0].raw).toContain('\tby mail.example.org')
    expect(message.capabilities.completeHeaders).toBe(true)
    expect(message.capabilities.body).toBe(false)
    expect(message.warnings.concat(outcome.warnings).map(w => w.code)).toContain('raw.headers-only')
  })

  it('treats a pasted full message as EML', async () => {
    const outcome = await parseTextInput(`${HEADERS}\r\n\r\nHello Bob\r\n`, { limits: DEFAULT_LIMITS })
    expect(outcome.format).toBe('eml')
    expect(outcome.messages[0].body.text).toContain('Hello Bob')
    expect(outcome.messages[0].rawBody).toBe('Hello Bob\r\n')
  })

  it('returns a failed outcome with a clear error for invalid input', async () => {
    const outcome = await parseTextInput('', { limits: DEFAULT_LIMITS })
    expect(outcome.status).toBe('failed')
    expect(outcome.errors[0].message).toMatch(/Nothing to analyse/)
  })

  it('marks header blocks without From/Date as incomplete', async () => {
    const outcome = await parseTextInput('Subject: only a subject\nX-Thing: 1', { limits: DEFAULT_LIMITS })
    expect(outcome.messages[0].capabilities.completeHeaders).toBe(false)
  })
})
