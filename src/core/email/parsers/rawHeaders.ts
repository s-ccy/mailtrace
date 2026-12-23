import type { ParseWarning } from '../models/email'
import { parseHeaderBlock } from '../normalisation/headers'
import { buildMessage } from '../normalisation/message'
import { validateHeaderText } from '../validation/rawHeaders'
import { decodeUtf8OrLatin1 } from './binary'
import { OutcomeBuilder } from './common'
import { sniffHeaders } from './detect'
import { parseEmlBytes } from './eml'
import type { ByteSource, DetectionResult, EmailParserAdapter, ParseOptions, ParseOutcome, ParserCapabilities, ResourceLimits } from './types'
import { LimitError } from './types'

export const RAW_HEADERS_CAPABILITIES: ParserCapabilities = {
  format: 'raw-headers',
  label: 'Pasted raw headers',
  extensions: [],
  supportLevel: 'full',
  extracts: [
    'Header fields in original order with raw text, unfolded and decoded values',
    'Partial header sets (for example only Received or Authentication-Results fields)',
    'A full pasted message source is parsed as EML (body, MIME, attachments)',
  ],
  limitations: [
    'Without the body, DKIM body hashes and URL/attachment checks cannot be performed.',
    'MailTrace cannot confirm that pasted headers are complete or unmodified.',
  ],
  dkimVerifiable: false,
}

const IDENTITY_FIELDS = ['from', 'date']

export interface TextParseOptions {
  limits: ResourceLimits
  signal?: AbortSignal
  onProgress?: ParseOptions['onProgress']
  label?: string
  kind?: 'paste' | 'sample'
  sampleId?: string
}

/**
 * Parses pasted text: a header block (raw-headers) or, when a body follows the blank line,
 * a complete message (treated as EML). Invalid input yields a failed outcome with clear errors.
 */
export async function parseTextInput(text: string, options: TextParseOptions): Promise<ParseOutcome> {
  const validation = validateHeaderText(text, options.limits)
  const kind = options.kind ?? 'paste'
  const encoded = new TextEncoder().encode(text)
  const detection: DetectionResult = validation.hasBody
    ? { format: 'eml', confidence: 'high', reason: 'Pasted text contains a header block followed by a blank line and a message body.' }
    : sniffHeaders(encoded.subarray(0, 64 * 1024), 'raw-headers') ?? { format: 'raw-headers', confidence: 'low', reason: 'Pasted text.' }
  const builder = new OutcomeBuilder(detection.format, detection)
  if (!validation.valid) {
    validation.problems.forEach(problem => {
      if (/exceeds the .* limit/.test(problem)) builder.limit(/header limit/.test(problem) ? 'maxHeaderBytes' : 'maxMessageBytes', problem)
      builder.error('input.invalid', problem)
    })
    return builder.build()
  }
  options.onProgress?.({ stage: 'Parsing headers' })
  try {
    if (validation.hasBody) {
      const result = await parseEmlBytes(encoded, {
        source: { kind, format: 'eml', filename: options.label, size: encoded.length, sampleId: options.sampleId },
        limits: options.limits,
        signal: options.signal,
        extraWarnings: validation.warnings,
      })
      result.limits.forEach(notice => builder.limit(notice.limit, notice.message))
      builder.addMessage(result.message)
    } else {
      builder.addMessage(parseHeaderOnly(text, options, validation.warnings))
    }
    const message = builder.messages[0]
    builder.entries = [{ position: 0, messageIndex: 0, status: 'ok', subject: message.subject, from: message.from[0]?.address, date: message.date?.iso }]
  } catch (error) {
    builder.fail(error instanceof RangeError ? new LimitError('maxHeaderBytes', error.message) : error)
  }
  return builder.build()
}

function parseHeaderOnly(text: string, options: TextParseOptions, inputWarnings: ParseWarning[]) {
  const block = parseHeaderBlock(text, options.limits.maxHeaderBytes)
  const keys = new Set(block.headers.map(header => header.key))
  const looksComplete = IDENTITY_FIELDS.every(key => keys.has(key)) && (keys.has('received') || keys.has('message-id'))
    && !block.warnings.some(warning => warning.code === 'header.malformed-line' || warning.code === 'header.orphan-continuation')
  const warnings: ParseWarning[] = [...inputWarnings, ...block.warnings]
  warnings.push({
    code: 'raw.headers-only',
    severity: 'info',
    message: looksComplete
      ? 'Only headers were provided. They appear to be a complete header block, but MailTrace cannot confirm nothing was removed. Body, URL, attachment and DKIM body-hash checks are unavailable.'
      : 'Only a partial set of headers was provided. Checks that depend on missing fields, the body or the complete header block will be reported as unavailable.',
  })
  return buildMessage({
    rawHeaders: block.rawHeaders,
    headers: block.headers,
    source: { kind: options.kind ?? 'paste', format: 'raw-headers', filename: options.label, size: new TextEncoder().encode(text).length, sampleId: options.sampleId },
    warnings,
    capabilities: { completeHeaders: looksComplete },
    extractedFields: ['headers', 'rawHeaders'],
  })
}

export const rawHeadersAdapter: EmailParserAdapter = {
  format: 'raw-headers',
  capabilities: RAW_HEADERS_CAPABILITIES,
  sniff: head => sniffHeaders(head, 'raw-headers'),
  async validate(source: ByteSource) {
    const text = decodeUtf8OrLatin1(await source.read(0, Math.min(source.size, 1024 * 1024))).text
    const result = validateHeaderText(text, { maxMessageBytes: Infinity, maxHeaderBytes: Infinity } as ResourceLimits)
    return { valid: result.valid, problems: result.problems }
  },
  async parse(source: ByteSource, options: ParseOptions): Promise<ParseOutcome> {
    if (source.size > options.limits.maxMessageBytes) {
      const builder = new OutcomeBuilder('raw-headers', { format: 'raw-headers', confidence: 'low', reason: 'Text input.' })
      builder.fail(new LimitError('maxMessageBytes', `The input exceeds the ${Math.floor(options.limits.maxMessageBytes / 1024 / 1024)} MiB limit.`))
      return builder.build()
    }
    const text = decodeUtf8OrLatin1(await source.read(0, source.size)).text
    return parseTextInput(text, { limits: options.limits, signal: options.signal, onProgress: options.onProgress, label: options.filename ?? source.name })
  },
}
