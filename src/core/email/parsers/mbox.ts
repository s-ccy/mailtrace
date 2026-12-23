import { parseHeaderBlock } from '../normalisation/headers'
import { decodeUtf8OrLatin1 } from './binary'
import { OutcomeBuilder, formatBytes, selectEntryPosition, throwIfAborted, yieldToEventLoop } from './common'
import { sniffMbox } from './detect'
import { findHeaderEnd, parseEmlBytes } from './eml'
import type { ByteSource, ContainerEntry, EmailParserAdapter, ParseOptions, ParseOutcome, ParserCapabilities, ResourceLimits } from './types'
import { LimitError, ParseError } from './types'

const CHUNK_SIZE = 1024 * 1024
const PREVIEW_BYTES = 16 * 1024
const LINE_HEAD = 256

export interface MboxIndexEntry {
  /** Offset of the "From " separator line. */
  separatorOffset: number
  /** First byte of the message (after the separator line). */
  start: number
  /** Exclusive end offset (start of the next separator, or end of file). */
  end: number
  separator: string
}

export interface MboxIndex {
  entries: MboxIndexEntry[]
  /** True when more messages exist beyond the message limit. */
  truncated: boolean
  bytesScanned: number
}

const STRICT_SEPARATOR = /^From \S+ .*\d{4}/

/** Streams through the mailbox in chunks, recording message boundaries without loading the whole file. */
export async function indexMbox(source: ByteSource, limits: ResourceLimits, options: Pick<ParseOptions, 'signal' | 'onProgress'> = {}): Promise<MboxIndex> {
  const entries: MboxIndexEntry[] = []
  let current: MboxIndexEntry | undefined
  let truncated = false
  let lineStart = 0
  let head: number[] = []
  let lineLength = 0
  let previousBlank = true

  const handleLine = (): boolean => {
    const text = String.fromCharCode(...head)
    const blank = lineLength === 0 || (lineLength === 1 && head[0] === 0x0d)
    const separator = text.startsWith('From ') && (lineStart === 0 || previousBlank || STRICT_SEPARATOR.test(text))
    previousBlank = blank
    if (!separator) return true
    if (current) {
      current.end = lineStart
      entries.push(current)
      current = undefined
    }
    if (entries.length >= limits.maxMessages) {
      truncated = true
      return false
    }
    current = { separatorOffset: lineStart, start: lineStart + lineLength + 1, end: source.size, separator: text.replace(/\r$/, '') }
    return true
  }

  let offset = 0
  scan: while (offset < source.size) {
    throwIfAborted(options.signal)
    const bytes = await source.read(offset, CHUNK_SIZE)
    if (bytes.length === 0) break
    let position = 0
    while (position < bytes.length) {
      const newline = bytes.indexOf(0x0a, position)
      const end = newline === -1 ? bytes.length : newline
      if (head.length < LINE_HEAD) head.push(...bytes.subarray(position, Math.min(end, position + LINE_HEAD - head.length)))
      lineLength += end - position
      if (newline === -1) break
      if (!handleLine()) break scan
      lineStart = offset + newline + 1
      head = []
      lineLength = 0
      position = newline + 1
    }
    offset += bytes.length
    options.onProgress?.({ stage: 'Scanning mailbox (bytes)', processed: offset, total: source.size })
  }
  if (!truncated && lineLength > 0) handleLine()
  if (current && !truncated) {
    current.end = source.size
    entries.push(current)
  }
  for (const entry of entries) entry.start = Math.min(entry.start, entry.end)
  return { entries, truncated, bytesScanned: Math.min(offset, source.size) }
}

/** Reverses mboxrd/mboxo quoting: a line of ">From " (or ">>From ") loses one leading ">". */
export function unescapeFromLines(bytes: Uint8Array): { bytes: Uint8Array; count: number } {
  const out = new Uint8Array(bytes.length)
  let written = 0
  let count = 0
  let lineStart = true
  for (let i = 0; i < bytes.length; i++) {
    if (lineStart && bytes[i] === 0x3e) {
      let j = i
      while (bytes[j] === 0x3e) j++
      if (bytes[j] === 0x46 && bytes[j + 1] === 0x72 && bytes[j + 2] === 0x6f && bytes[j + 3] === 0x6d && bytes[j + 4] === 0x20) {
        count++
        lineStart = false
        continue
      }
    }
    out[written++] = bytes[i]
    lineStart = bytes[i] === 0x0a
  }
  return { bytes: out.subarray(0, written), count }
}

/** Removes the single blank line that separates a message from the next "From " line. */
function stripSeparatorBlankLine(bytes: Uint8Array): Uint8Array {
  const n = bytes.length
  if (n >= 4 && bytes[n - 4] === 0x0d && bytes[n - 3] === 0x0a && bytes[n - 2] === 0x0d && bytes[n - 1] === 0x0a) return bytes.subarray(0, n - 2)
  if (n >= 2 && bytes[n - 2] === 0x0a && bytes[n - 1] === 0x0a) return bytes.subarray(0, n - 1)
  return bytes
}

async function previewEntry(source: ByteSource, entry: MboxIndexEntry, position: number, folderPath?: string): Promise<ContainerEntry> {
  const length = entry.end - entry.start
  if (length <= 0) return { position, folderPath, status: 'error', error: 'Empty message: the separator line is not followed by any content.' }
  const bytes = await source.read(entry.start, Math.min(length, PREVIEW_BYTES))
  const split = findHeaderEnd(bytes)
  const text = decodeUtf8OrLatin1(split ? bytes.subarray(split.headerStart, split.headerEnd) : bytes).text
  try {
    const block = parseHeaderBlock(text)
    if (block.headers.length === 0) return { position, status: 'error', error: 'No header fields follow the "From " separator line.' }
    const find = (key: string) => block.headers.find(header => header.key === key)
    const date = find('date')?.value
    const parsedDate = date ? Date.parse(date) : NaN
    return {
      position,
      status: 'ok',
      subject: find('subject')?.decoded,
      from: find('from')?.decoded,
      date: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : date,
    }
  } catch (error) {
    return { position, status: 'error', error: error instanceof Error ? error.message : String(error) }
  }
}

export const MBOX_CAPABILITIES: ParserCapabilities = {
  format: 'mbox',
  label: 'MBOX mailbox',
  extensions: ['.mbox', '.mbx'],
  supportLevel: 'full',
  extracts: [
    'Message boundaries from "From " separator lines, read in 1 MiB chunks without loading the whole file',
    'Subject, sender and date previews for every message (up to the message limit)',
    'The selected message is parsed as a full EML message (headers, MIME, body, attachments, raw body)',
    'mboxrd/mboxo ">From " quoting is reversed before parsing',
  ],
  limitations: [
    'Only the first messages up to the configured message limit are listed.',
    'mboxcl/mboxcl2 Content-Length framing is not used; separators are detected from "From " lines.',
    'Unescaped "From " lines inside bodies (written by non-conforming tools) can split a message.',
    'Reversing ">From " quoting is ambiguous for mboxo files; DKIM body hashes of affected messages may not match.',
  ],
  dkimVerifiable: true,
}

export const mboxAdapter: EmailParserAdapter = {
  format: 'mbox',
  capabilities: MBOX_CAPABILITIES,
  sniff: head => sniffMbox(head),
  async validate(source: ByteSource) {
    const head = await source.read(0, Math.min(source.size, 4096))
    return sniffMbox(head) ? { valid: true, problems: [] } : { valid: false, problems: ['The file does not begin with an mbox "From " separator line.'] }
  },
  async parse(source: ByteSource, options: ParseOptions): Promise<ParseOutcome> {
    const head = await source.read(0, Math.min(source.size, 4096))
    const detection = sniffMbox(head) ?? { format: 'mbox' as const, confidence: 'low' as const, reason: 'Parsed as MBOX on request.' }
    const builder = new OutcomeBuilder('mbox', detection)
    const filename = options.filename ?? source.name
    try {
      if (source.size > options.limits.maxContainerBytes) {
        throw new LimitError('maxContainerBytes', `The mailbox is ${formatBytes(source.size)}, larger than the ${formatBytes(options.limits.maxContainerBytes)} container limit. Split the mailbox and import the parts separately.`)
      }
      const index = await indexMbox(source, options.limits, options)
      if (index.entries.length === 0) throw new ParseError('mbox.no-messages', 'No messages were found: the file contains no "From " separator lines.')
      if (index.truncated) {
        builder.limit('maxMessages', `The mailbox contains more than ${options.limits.maxMessages} messages; only the first ${options.limits.maxMessages} are listed (scanning stopped at ${formatBytes(index.bytesScanned)} of ${formatBytes(source.size)}). Split the mailbox to review the rest.`)
      }
      for (let i = 0; i < index.entries.length; i++) {
        if (i % 50 === 0) {
          throwIfAborted(options.signal)
          options.onProgress?.({ stage: 'Reading message previews', processed: i, total: index.entries.length })
          await yieldToEventLoop()
        }
        builder.entries.push(await previewEntry(source, index.entries[i], i))
      }
      const total = index.entries.length
      const selected = selectEntryPosition(options, total)
      builder.selectedEntry = selected
      const entry = index.entries[selected]
      options.onProgress?.({ stage: `Parsing message ${selected + 1}` })
      try {
        if (entry.end - entry.start > options.limits.maxMessageBytes) {
          throw new ParseError('limit.maxMessageBytes', `Message ${selected + 1} is ${formatBytes(entry.end - entry.start)}, which exceeds the ${formatBytes(options.limits.maxMessageBytes)} per-message limit.`)
        }
        const raw = stripSeparatorBlankLine(await source.read(entry.start, entry.end - entry.start))
        const unescaped = unescapeFromLines(raw)
        const result = await parseEmlBytes(unescaped.bytes, {
          source: { kind: 'file', format: 'mbox', filename, size: source.size, container: { index: selected, total } },
          limits: options.limits,
          signal: options.signal,
          extraWarnings: unescaped.count > 0 ? [{ code: 'mbox.from-unescaped', severity: 'info', message: `${unescaped.count} ">From " line(s) were unescaped to restore the original "From " text.` }] : [],
        })
        result.limits.forEach(notice => builder.limit(notice.limit, notice.message))
        const messageIndex = builder.addMessage(result.message)
        builder.entries[selected] = { ...builder.entries[selected], status: 'ok', messageIndex, error: undefined }
      } catch (error) {
        builder.entries[selected] = { ...builder.entries[selected], status: 'error', error: error instanceof Error ? error.message : String(error) }
        builder.fail(error)
      }
      const failed = builder.entries.filter(item => item.status === 'error').length
      if (failed > 0) builder.warn('mbox.unparseable-entries', `${failed} of ${total} messages could not be read; they are marked as errors in the message list.`)
    } catch (error) {
      builder.fail(error)
    }
    return builder.build()
  },
}
