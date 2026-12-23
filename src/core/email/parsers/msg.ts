import { u32 } from './binary'
import type { CfbEntry } from './cfb'
import { CfbReader } from './cfb'
import { OutcomeBuilder, throwIfAborted } from './common'
import { sniffMsg } from './detect'
import { readAll } from './eml'
import { buildMapiMessage, PT } from './mapi'
import type { MapiValue, PropertySource } from './mapi'
import type { ByteSource, EmailParserAdapter, ParseOptions, ParseOutcome, ParserCapabilities } from './types'
import { ParseError } from './types'

const SUBSTG = /^__substg1\.0_([0-9A-F]{4})([0-9A-F]{4})$/i
const PROPERTIES = '__properties_version1.0'
const FIXED_TYPES = new Set<number>([PT.SHORT, PT.LONG, PT.FLOAT, PT.DOUBLE, PT.CURRENCY, PT.APPTIME, PT.ERROR, PT.BOOLEAN, PT.LONGLONG, PT.SYSTIME])
const STRING_PREFERENCE = [PT.UNICODE, PT.STRING8, PT.BINARY]

/** Exposes one MSG storage (message, recipient or attachment) as a lazy MAPI property source. */
export class MsgStorageProperties implements PropertySource {
  private readonly fixed = new Map<number, MapiValue>()
  private readonly streams = new Map<number, { type: number; entry: CfbEntry }[]>()
  private readonly reader: CfbReader

  /** headerSize: 32 for the top-level message, 24 for embedded messages, 8 for recipients/attachments. */
  constructor(reader: CfbReader, storage: CfbEntry, headerSize: number) {
    this.reader = reader
    for (const child of storage.children) {
      const match = SUBSTG.exec(child.name)
      if (!match) continue
      const id = parseInt(match[1], 16)
      const type = parseInt(match[2], 16)
      const list = this.streams.get(id) ?? []
      list.push({ type, entry: child })
      this.streams.set(id, list)
    }
    const propertiesEntry = reader.child(storage, PROPERTIES)
    if (propertiesEntry && propertiesEntry.type === 2) {
      const data = reader.read(propertiesEntry)
      for (let offset = headerSize; offset + 16 <= data.length; offset += 16) {
        const tag = u32(data, offset)
        const type = tag & 0xffff
        const id = tag >>> 16
        if (FIXED_TYPES.has(type)) this.fixed.set(id, { type, data: data.slice(offset + 8, offset + 16) })
      }
    }
  }

  private stream(id: number): { type: number; entry: CfbEntry } | undefined {
    const list = this.streams.get(id)
    if (!list) return undefined
    for (const type of STRING_PREFERENCE) {
      const match = list.find(item => item.type === type && item.entry.type === 2)
      if (match) return match
    }
    return list.find(item => item.entry.type === 2)
  }

  has(id: number): boolean {
    return this.fixed.has(id) || this.streams.has(id)
  }

  async read(id: number): Promise<MapiValue | undefined> {
    const fixed = this.fixed.get(id)
    if (fixed) return fixed
    const stream = this.stream(id)
    if (!stream) return undefined
    return { type: stream.type, data: this.reader.read(stream.entry) }
  }

  sizeOf(id: number): number | undefined {
    return this.stream(id)?.entry.size
  }
}

function subStorages(storage: CfbEntry, prefix: string): CfbEntry[] {
  return storage.children
    .filter(entry => entry.type === 1 && entry.name.toLowerCase().startsWith(prefix))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export const MSG_CAPABILITIES: ParserCapabilities = {
  format: 'msg',
  label: 'Outlook MSG (MS-OXMSG)',
  extensions: ['.msg'],
  supportLevel: 'partial',
  extracts: [
    'Internet transport headers (PR_TRANSPORT_MESSAGE_HEADERS) when Outlook stored them',
    'Otherwise sender, recipients, subject, date and Message-ID rebuilt from MAPI properties (clearly marked as synthesised)',
    'Plain-text body and HTML body (HTML is shown as inert text only)',
    'Attachment metadata (name, MIME type, size, content ID, method)',
  ],
  limitations: [
    'The original MIME body bytes are not stored in MSG files, so DKIM body hashes cannot be verified.',
    'Messages without transport headers (drafts, locally composed or some exported items) have no Received/authentication headers.',
    'Bodies stored only as compressed RTF are not decoded.',
    'Embedded .msg attachments are listed but not analysed; signed/encrypted (S/MIME) content is not decrypted.',
  ],
  dkimVerifiable: false,
}

export const msgAdapter: EmailParserAdapter = {
  format: 'msg',
  capabilities: MSG_CAPABILITIES,
  sniff: head => sniffMsg(head),
  async validate(source: ByteSource) {
    const head = await source.read(0, Math.min(source.size, 64 * 1024))
    return sniffMsg(head) ? { valid: true, problems: [] } : { valid: false, problems: ['The file is not an OLE compound file.'] }
  },
  async parse(source: ByteSource, options: ParseOptions): Promise<ParseOutcome> {
    const head = await source.read(0, Math.min(source.size, 64 * 1024))
    const detection = sniffMsg(head) ?? { format: 'msg' as const, confidence: 'low' as const, reason: 'Parsed as MSG on request.' }
    const builder = new OutcomeBuilder('msg', detection)
    try {
      options.onProgress?.({ stage: 'Reading Outlook message' })
      const bytes = await readAll(source, options.limits.maxMessageBytes, 'message')
      const reader = new CfbReader(bytes)
      throwIfAborted(options.signal)
      const isMessage = reader.root.children.some(entry => SUBSTG.test(entry.name) || entry.name === PROPERTIES)
      if (!isMessage) {
        throw new ParseError('msg.not-outlook', 'This is an OLE compound file but not an Outlook message (it has no MAPI property streams). It may be a Word, Excel or other Office document.')
      }
      options.onProgress?.({ stage: 'Reading message properties' })
      const props = new MsgStorageProperties(reader, reader.root, 32)
      const result = await buildMapiMessage({
        props,
        recipients: async () => subStorages(reader.root, '__recip_version1.0_').map(storage => new MsgStorageProperties(reader, storage, 8)),
        attachments: async () => subStorages(reader.root, '__attach_version1.0_').map(storage => new MsgStorageProperties(reader, storage, 8)),
        source: { kind: 'file', format: 'msg', filename: options.filename ?? source.name, size: source.size },
        limits: options.limits,
        containerLabel: 'MSG',
      })
      result.limits.forEach(notice => builder.limit(notice.limit, notice.message))
      result.message.warnings.filter(warning => warning.code === 'mapi.no-transport-headers').forEach(warning => builder.warn(warning.code, warning.message))
      builder.addMessage(result.message)
      builder.entries = [{ position: 0, messageIndex: 0, status: 'ok', subject: result.message.subject, from: result.message.from[0]?.address, date: result.message.date?.iso }]
    } catch (error) {
      builder.fail(error)
    }
    return builder.build()
  },
}
