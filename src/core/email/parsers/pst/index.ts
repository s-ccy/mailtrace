import type { ParseWarning } from '../../models/email'
import { filetimeToIso } from '../binary'
import { OutcomeBuilder, formatBytes, selectEntryPosition, throwIfAborted, yieldToEventLoop } from '../common'
import { sniffPst } from '../detect'
import { buildMapiMessage, PID, readInt, readString } from '../mapi'
import type { PropertySource } from '../mapi'
import type { ByteSource, ContainerEntry, DetectionResult, EmailParserAdapter, ParseOptions, ParseOutcome, ParserCapabilities } from '../types'
import { LimitError, ParseError } from '../types'
import { NDB_CRYPT_CYCLIC, NDB_CRYPT_PERMUTE } from './crypt'
import { PropertyContext, TableContext } from './ltp'
import { PstNdb, readPstHeader } from './ndb'

export const NID_MESSAGE_STORE = 0x21
export const NID_ROOT_FOLDER = 0x122
export const NID_ATTACHMENT_TABLE = 0x671
export const NID_RECIPIENT_TABLE = 0x692
const NID_TYPE_NORMAL_FOLDER = 0x02
const NID_TYPE_HIERARCHY_TABLE = 0x0d
const NID_TYPE_CONTENTS_TABLE = 0x0e
const PID_PST_PASSWORD = 0x67ff
const MAX_FOLDERS = 5000
const MAX_FOLDER_DEPTH = 64

export interface PstMessageRef {
  nid: number
  folderPath: string
}

export interface PstListing {
  entries: ContainerEntry[]
  messages: PstMessageRef[]
  folders: string[]
  truncated: boolean
  folderErrors: string[]
}

function relatedNid(nid: number, type: number): number {
  return ((nid & ~0x1f) | type) >>> 0
}

async function openPc(ndb: PstNdb, nid: number, maxValueBytes?: number): Promise<PropertyContext | undefined> {
  const node = await ndb.lookupNode(nid)
  if (!node) return undefined
  return PropertyContext.open(ndb, node.bidData, node.bidSub, maxValueBytes)
}

async function openTable(ndb: PstNdb, nid: number): Promise<TableContext | undefined> {
  const node = await ndb.lookupNode(nid)
  if (!node) return undefined
  return TableContext.open(ndb, node.bidData, node.bidSub)
}

async function previewTime(row: PropertySource): Promise<string | undefined> {
  for (const id of [PID.MESSAGE_DELIVERY_TIME, PID.CLIENT_SUBMIT_TIME]) {
    const value = await row.read(id)
    if (value && value.data.length >= 8) return filetimeToIso(value.data, 0)
  }
  return undefined
}

/** Enumerates folders depth-first from the root folder and lists messages from contents tables. */
export async function listPstMessages(ndb: PstNdb, options: Pick<ParseOptions, 'limits' | 'signal' | 'onProgress'>): Promise<PstListing> {
  const listing: PstListing = { entries: [], messages: [], folders: [], truncated: false, folderErrors: [] }
  const visited = new Set<number>()
  const visit = async (nid: number, parentPath: string, depth: number): Promise<void> => {
    if (listing.truncated || visited.has(nid)) return
    if (depth > MAX_FOLDER_DEPTH || visited.size >= MAX_FOLDERS) {
      listing.folderErrors.push('The folder tree is deeper or larger than expected; remaining folders were skipped.')
      return
    }
    visited.add(nid)
    throwIfAborted(options.signal)
    let path = parentPath
    try {
      const pc = await openPc(ndb, nid)
      if (!pc) throw new ParseError('pst.folder-missing', `Folder node 0x${nid.toString(16)} is missing.`)
      const name = (await readString(pc, PID.DISPLAY_NAME)) ?? ''
      path = nid === NID_ROOT_FOLDER ? '' : `${parentPath}/${name || `(folder 0x${nid.toString(16)})`}`
      if (nid !== NID_ROOT_FOLDER) listing.folders.push(path)
      options.onProgress?.({ stage: `Reading folder ${path || '/'}`, processed: listing.messages.length })

      const contents = await openTable(ndb, relatedNid(nid, NID_TYPE_CONTENTS_TABLE))
      for (let i = 0; contents && i < contents.rowCount; i++) {
        if (listing.messages.length >= options.limits.maxMessages) {
          listing.truncated = true
          break
        }
        const position = listing.messages.length
        try {
          const row = contents.row(i)
          listing.messages.push({ nid: row.rowId, folderPath: path })
          listing.entries.push({
            position,
            folderPath: path,
            status: 'ok',
            subject: (await readString(row, PID.SUBJECT))?.replace(/^\u0001./, ''),
            from: (await readString(row, PID.SENT_REPRESENTING_NAME)) ?? (await readString(row, PID.SENDER_NAME)),
            date: await previewTime(row),
          })
        } catch (error) {
          if (listing.messages.length === position) listing.messages.push({ nid: 0, folderPath: path })
          listing.entries[position] = { position, folderPath: path, status: 'error', error: error instanceof Error ? error.message : String(error) }
        }
        if (i % 100 === 99) {
          throwIfAborted(options.signal)
          await yieldToEventLoop()
        }
      }

      const hierarchy = await openTable(ndb, relatedNid(nid, NID_TYPE_HIERARCHY_TABLE))
      for (let i = 0; hierarchy && i < hierarchy.rowCount && !listing.truncated; i++) {
        const child = hierarchy.row(i).rowId
        if ((child & 0x1f) === NID_TYPE_NORMAL_FOLDER) await visit(child, path, depth + 1)
      }
    } catch (error) {
      if (error instanceof ParseError && error.code === 'cancelled') throw error
      if (error instanceof LimitError) throw error
      if (nid === NID_ROOT_FOLDER) throw error
      listing.folderErrors.push(`Folder ${path || `0x${nid.toString(16)}`} could not be read: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  await visit(NID_ROOT_FOLDER, '', 0)
  return listing
}

async function tableRows(ndb: PstNdb, pc: PropertyContext, nid: number): Promise<TableContext | undefined> {
  const sub = pc.heap.subnodes.get(nid)
  if (!sub) return undefined
  return TableContext.open(ndb, sub.bidData, sub.bidSub)
}

const OST_EXPLANATION = 'OST files are Outlook offline caches of a server mailbox. They may hold only part of the mailbox (sync window, headers-only items, unsynchronised folders), can be compressed or protected, and are tied to the original profile. Treat missing messages or headers as cache gaps, not evidence.'

function capabilities(format: 'pst' | 'ost'): ParserCapabilities {
  const common = [
    'Folder tree and message list with subject, sender and date previews (up to the message limit)',
    'Internet transport headers (PR_TRANSPORT_MESSAGE_HEADERS) of the selected message when stored',
    'Otherwise sender, recipients, subject, date and Message-ID rebuilt from MAPI properties (marked as synthesised)',
    'Plain-text and HTML bodies (HTML shown as inert text only) and attachment metadata',
    'Unicode (version 23) and ANSI (version 14/15) files with no, permutation or cyclic block encoding',
  ]
  const limitations = [
    'Best-effort native reader: unusual or damaged files may be only partly readable; errors are reported per folder or message.',
    'The original MIME body bytes are not stored, so DKIM body hashes cannot be verified.',
    'Files with a PST password, or protected with EDP/WIP encryption, are not opened.',
    'Bodies stored only as compressed RTF are not decoded; embedded message attachments are listed only.',
    'Search folders and associated (hidden) items are skipped.',
  ]
  if (format === 'ost') {
    return {
      format: 'ost',
      label: 'Outlook OST (offline cache)',
      extensions: ['.ost'],
      supportLevel: 'best-effort',
      extracts: [...common, 'Outlook 2013+ 4 KiB-page OST layout (version 36) including zlib-compressed blocks, where the browser supports DecompressionStream'],
      limitations: [OST_EXPLANATION, 'The 4 KiB-page layout is not covered by the public [MS-PST] specification; support follows community documentation (libpff) and is experimental.', ...limitations],
      dkimVerifiable: false,
    }
  }
  return {
    format: 'pst',
    label: 'Outlook PST (personal folders)',
    extensions: ['.pst'],
    supportLevel: 'best-effort',
    extracts: common,
    limitations,
    dkimVerifiable: false,
  }
}

export const PST_CAPABILITIES = capabilities('pst')
export const OST_CAPABILITIES = capabilities('ost')

/** Parses a PST/OST container: lists all messages and parses the selected one. */
export async function parsePstContainer(source: ByteSource, options: ParseOptions, requested: 'pst' | 'ost'): Promise<ParseOutcome> {
  const head = await source.read(0, Math.min(source.size, 564))
  const sniffed = sniffPst(head)
  const detection: DetectionResult = sniffed ?? { format: requested, confidence: 'low', reason: `Parsed as ${requested.toUpperCase()} on request.` }
  const format = sniffed && (sniffed.format === 'pst' || sniffed.format === 'ost') ? sniffed.format : requested
  const builder = new OutcomeBuilder(format, detection)
  const label = format.toUpperCase()
  const filename = options.filename ?? source.name
  try {
    if (source.size > options.limits.maxContainerBytes) {
      throw new LimitError('maxContainerBytes', `The ${label} file is ${formatBytes(source.size)}, larger than the ${formatBytes(options.limits.maxContainerBytes)} container limit. Export the relevant folder or messages from Outlook instead.`)
    }
    options.onProgress?.({ stage: `Reading ${label} header` })
    const header = readPstHeader(head, source.size)
    const ndb = new PstNdb(source, header)
    if (format === 'ost') builder.warn('ost.offline-cache', OST_EXPLANATION)
    if (header.variant === 'unicode-4k') builder.warn('pst.4k-layout', `This file uses the Outlook 2013+ 4 KiB-page layout (version ${header.version}), which is not in the public specification. MailTrace reads it on a best-effort basis.`)
    if (header.variant === 'ansi') builder.warn('pst.ansi', 'This is a legacy ANSI (Outlook 97–2002) file; text is decoded using the stored code page.', 'info')
    if (header.cryptMethod === NDB_CRYPT_PERMUTE || header.cryptMethod === NDB_CRYPT_CYCLIC) {
      builder.warn('pst.obfuscation', `Blocks use ${header.cryptMethod === NDB_CRYPT_PERMUTE ? 'permutation' : 'cyclic'} encoding (an obfuscation, not encryption); MailTrace decodes it.`, 'info')
    }

    const store = await openPc(ndb, NID_MESSAGE_STORE)
    if (!store) throw new ParseError('pst.no-store', `The ${label} message store node is missing; the file is corrupt or incomplete.`)
    const password = await readInt(store, PID_PST_PASSWORD)
    if (password !== undefined && password !== 0) {
      throw new ParseError('pst.password', `This ${label} file is password-protected. MailTrace does not bypass PST passwords; remove the password in Outlook (Data File Settings) or export the messages as .eml or .msg.`)
    }

    const listing = await listPstMessages(ndb, options)
    builder.folders = listing.folders
    builder.entries = listing.entries
    listing.folderErrors.forEach(message => builder.warn('pst.folder-error', message))
    if (listing.truncated) {
      builder.limit('maxMessages', `The ${label} file contains more than ${options.limits.maxMessages} messages; only the first ${options.limits.maxMessages} are listed. Export the relevant folder to review the rest.`)
    }
    if (listing.messages.length === 0) {
      throw new ParseError('pst.no-messages', format === 'ost'
        ? 'No messages were found in this OST. The offline cache may be empty, not yet synchronised, or store items in a form MailTrace cannot read.'
        : 'No messages were found in this PST file.')
    }

    const selected = selectEntryPosition(options, listing.messages.length)
    builder.selectedEntry = selected
    const ref = listing.messages[selected]
    options.onProgress?.({ stage: `Parsing message ${selected + 1} of ${listing.messages.length}` })
    try {
      if (builder.entries[selected]?.status === 'error') throw new ParseError('pst.entry-unreadable', builder.entries[selected].error ?? 'The message entry could not be read.')
      const pc = await openPc(ndb, ref.nid, options.limits.maxBodyChars * 2 + 1024)
      if (!pc) {
        throw new ParseError('pst.message-missing', format === 'ost'
          ? 'This message is listed but its content is not in the offline cache (not downloaded or headers-only).'
          : 'This message is listed but its data node is missing; the file may be corrupt.')
      }
      const extraWarnings: ParseWarning[] = []
      const result = await buildMapiMessage({
        props: pc,
        recipients: async () => {
          const table = await tableRows(ndb, pc, NID_RECIPIENT_TABLE)
          return table ? Array.from({ length: table.rowCount }, (_, i) => table.row(i)) : []
        },
        attachments: async () => {
          const table = await tableRows(ndb, pc, NID_ATTACHMENT_TABLE)
          if (!table) return []
          const sources: PropertySource[] = []
          for (let i = 0; i < table.rowCount && i <= options.limits.maxAttachments; i++) {
            const row = table.row(i)
            const sub = pc.heap.subnodes.get(row.rowId)
            if (sub) sources.push(await PropertyContext.open(ndb, sub.bidData, sub.bidSub, 1024 * 1024))
            else sources.push(row)
          }
          return sources
        },
        source: { kind: 'file', format, filename, size: source.size, container: { index: selected, total: listing.messages.length, folderPath: ref.folderPath } },
        limits: options.limits,
        containerLabel: label,
        extraWarnings,
      })
      result.limits.forEach(notice => builder.limit(notice.limit, notice.message))
      const messageIndex = builder.addMessage(result.message)
      builder.entries[selected] = { ...builder.entries[selected], status: 'ok', messageIndex, error: undefined }
    } catch (error) {
      if (error instanceof ParseError && error.code === 'cancelled') throw error
      builder.entries[selected] = { ...builder.entries[selected], position: selected, status: 'error', error: error instanceof Error ? error.message : String(error) }
      builder.fail(error)
    }
    if (ndb.compressedBlocks > 0) builder.warn('ost.compressed', `${ndb.compressedBlocks} compressed block(s) were decompressed.`, 'info')
  } catch (error) {
    builder.fail(error)
  }
  return builder.build()
}

function makeAdapter(format: 'pst' | 'ost'): EmailParserAdapter {
  return {
    format,
    capabilities: format === 'pst' ? PST_CAPABILITIES : OST_CAPABILITIES,
    sniff: head => {
      const result = sniffPst(head)
      return result && result.format === format ? result : null
    },
    async validate(source: ByteSource) {
      try {
        readPstHeader(await source.read(0, Math.min(source.size, 564)), source.size)
        return { valid: true, problems: [] }
      } catch (error) {
        return { valid: false, problems: [error instanceof Error ? error.message : String(error)] }
      }
    },
    parse: (source, options) => parsePstContainer(source, options, format),
  }
}

export const pstAdapter = makeAdapter('pst')
export const ostAdapter = makeAdapter('ost')
