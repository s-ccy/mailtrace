/**
 * Test-only writer for minimal Unicode PST/OST files ([MS-PST]). It builds real NDB B-trees,
 * blocks (optionally permute/cyclic encoded and, for the 4 KiB layout, zlib-compressed),
 * heap-on-node, property contexts and table contexts so the native reader is exercised end to end.
 * It is deliberately simple: one heap block per node and at most two B-tree levels.
 */
import { cryptCyclic, cryptPermute } from '../../../src/core/email/parsers/pst/crypt'
import { pipeBytes } from '../../../src/core/email/parsers/pst/ndb'
import { utf16le, dateToFiletime } from './cfb'

export type PstPropValue =
  | { type: 0x001f; value: string }
  | { type: 0x0003; value: number }
  | { type: 0x000b; value: boolean }
  | { type: 0x0040; value: Date }
  | { type: 0x0102; value: Uint8Array }

export type PstProps = Record<number, PstPropValue>

export interface PstMessageSpec {
  props: PstProps
  recipients?: PstProps[]
  attachments?: PstProps[]
}

export interface PstFolderSpec {
  name: string
  messages?: PstMessageSpec[]
  folders?: PstFolderSpec[]
}

export interface PstBuildOptions {
  variant?: 'unicode' | 'unicode-4k'
  crypt?: 'none' | 'permute' | 'cyclic'
  client?: 'SM' | 'SO'
  /** Non-zero value stored as PidTagPstPassword. */
  password?: number
  /** 4K only: zlib-compress external data blocks (requires CompressionStream). */
  compress?: boolean
  folders: PstFolderSpec[]
  /** Raw override of bCryptMethod (for example 0x10 for EDP). */
  cryptByte?: number
  /** Message NIDs listed in contents tables but without a node (simulates OST cache gaps). */
  omitMessageNodes?: boolean
}

const PT_LONG = 0x0003
const PT_BOOLEAN = 0x000b
const PT_UNICODE = 0x001f
const PT_SYSTIME = 0x0040
const PT_BINARY = 0x0102
const MAX_HEAP_VALUE = 3000

function encodeValue(prop: PstPropValue): Uint8Array {
  switch (prop.type) {
    case PT_UNICODE: return utf16le(prop.value)
    case PT_LONG: { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, prop.value >>> 0, true); return b }
    case PT_BOOLEAN: return new Uint8Array([prop.value ? 1 : 0])
    case PT_SYSTIME: { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, dateToFiletime(prop.value), true); return b }
    default: return prop.value
  }
}

function u32le(value: number): Uint8Array {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, value >>> 0, true)
  return b
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) { out.set(part, offset); offset += part.length }
  return out
}

interface SubnodeData { nid: number; data: Uint8Array; subnodes?: SubnodeData[] }

/** Builds a single-block heap-on-node. Allocation i (0-based) gets HID (i + 1) << 5. */
function buildHeap(clientSig: number, userRootIndex: number, allocations: Uint8Array[]): Uint8Array {
  let offset = 12
  const starts: number[] = []
  for (const alloc of allocations) { starts.push(offset); offset += alloc.length }
  const end = offset
  const pageMap = end + (end % 2)
  const out = new Uint8Array(pageMap + 4 + (allocations.length + 1) * 2)
  const view = new DataView(out.buffer)
  view.setUint16(0, pageMap, true)
  out[2] = 0xec
  out[3] = clientSig
  view.setUint32(4, (userRootIndex + 1) << 5, true)
  allocations.forEach((alloc, i) => out.set(alloc, starts[i]))
  view.setUint16(pageMap, allocations.length, true)
  view.setUint16(pageMap + 2, 0, true)
  starts.forEach((start, i) => view.setUint16(pageMap + 4 + i * 2, start, true))
  view.setUint16(pageMap + 4 + allocations.length * 2, end, true)
  return out
}

class SubnodeAllocator {
  private counter = 1
  next(): number { return ((this.counter++ << 5) | 0x1f) >>> 0 }
}

/** Stores a variable value: in the heap when small, else in a subnode. Returns its HNID. */
function storeValue(data: Uint8Array, allocations: Uint8Array[], subnodes: SubnodeData[], ids: SubnodeAllocator): number {
  if (data.length === 0) return 0
  if (data.length <= MAX_HEAP_VALUE) {
    allocations.push(data)
    return allocations.length << 5
  }
  const nid = ids.next()
  subnodes.push({ nid, data })
  return nid
}

function buildPc(props: PstProps, ids = new SubnodeAllocator()): { heap: Uint8Array; subnodes: SubnodeData[] } {
  const allocations: Uint8Array[] = [new Uint8Array(8), new Uint8Array(0)]
  const subnodes: SubnodeData[] = []
  const keys = Object.keys(props).map(Number).sort((a, b) => a - b)
  const records = new Uint8Array(keys.length * 8)
  const view = new DataView(records.buffer)
  keys.forEach((id, i) => {
    const prop = props[id]
    view.setUint16(i * 8, id, true)
    view.setUint16(i * 8 + 2, prop.type, true)
    let value: number
    if (prop.type === PT_LONG) value = prop.value >>> 0
    else if (prop.type === PT_BOOLEAN) value = prop.value ? 1 : 0
    else value = storeValue(encodeValue(prop), allocations, subnodes, ids)
    view.setUint32(i * 8 + 4, value, true)
  })
  allocations[1] = records
  allocations[0] = new Uint8Array([0xb5, 2, 6, 0, ...u32le(keys.length ? 2 << 5 : 0)])
  return { heap: buildHeap(0xbc, 0, allocations), subnodes }
}

interface TcRow { rowId: number; values: PstProps }
interface TcColumn { id: number; type: number }

function fixedSize(type: number): number {
  if (type === PT_SYSTIME) return 8
  if (type === PT_BOOLEAN) return 1
  return 4
}

function buildTc(columns: TcColumn[], rows: TcRow[], ids = new SubnodeAllocator()): { heap: Uint8Array; subnodes: SubnodeData[] } {
  const all: TcColumn[] = [{ id: 0x67f2, type: PT_LONG }, ...columns]
  const sized = all.map((column, iBit) => ({ ...column, iBit, size: fixedSize(column.type), offset: 0 }))
  let offset = 4
  sized[0].offset = 0
  const rest = sized.slice(1)
  const place = (size: number) => {
    for (const column of rest.filter(item => item.size === size)) { column.offset = offset; offset += size }
    return offset
  }
  place(8)
  const end4 = place(4)
  const end2 = place(2)
  const end1 = place(1)
  const cebSize = Math.ceil(all.length / 8)
  const rowSize = end1 + cebSize

  const allocations: Uint8Array[] = [new Uint8Array(0), new Uint8Array(0)]
  const subnodes: SubnodeData[] = []
  const matrix = new Uint8Array(rows.length * rowSize)
  const mview = new DataView(matrix.buffer)
  rows.forEach((row, r) => {
    const base = r * rowSize
    mview.setUint32(base, row.rowId >>> 0, true)
    matrix[base + end1] |= 0x80
    for (const column of rest) {
      const prop = row.values[column.id]
      if (!prop) continue
      matrix[base + end1 + (column.iBit >> 3)] |= 1 << (7 - (column.iBit & 7))
      const cell = base + column.offset
      if (prop.type === PT_LONG) mview.setUint32(cell, prop.value >>> 0, true)
      else if (prop.type === PT_BOOLEAN) matrix[cell] = prop.value ? 1 : 0
      else if (prop.type === PT_SYSTIME) mview.setBigUint64(cell, dateToFiletime(prop.value), true)
      else mview.setUint32(cell, storeValue(encodeValue(prop), allocations, subnodes, ids), true)
    }
  })
  let hidRowIndex = 0
  let hnidRows = 0
  if (rows.length > 0) {
    const records = new Uint8Array(rows.length * 8)
    const rview = new DataView(records.buffer)
    ;[...rows.keys()].sort((a, b) => rows[a].rowId - rows[b].rowId).forEach((index, i) => {
      rview.setUint32(i * 8, rows[index].rowId >>> 0, true)
      rview.setUint32(i * 8 + 4, index, true)
    })
    allocations.push(records)
    const recordsHid = allocations.length << 5
    allocations[1] = new Uint8Array([0xb5, 4, 4, 0, ...u32le(recordsHid)])
    hidRowIndex = 2 << 5
    hnidRows = storeValue(matrix, allocations, subnodes, ids)
  } else {
    allocations[1] = new Uint8Array([0xb5, 4, 4, 0, 0, 0, 0, 0])
    hidRowIndex = 2 << 5
  }
  const tag = (column: TcColumn) => ((column.id << 16) | column.type) >>> 0
  const sortedCols = [...sized].sort((a, b) => tag(a) - tag(b))
  const info = new Uint8Array(22 + sortedCols.length * 8)
  const iview = new DataView(info.buffer)
  info[0] = 0x7c
  info[1] = sortedCols.length
  iview.setUint16(2, end4, true)
  iview.setUint16(4, end2, true)
  iview.setUint16(6, end1, true)
  iview.setUint16(8, rowSize, true)
  iview.setUint32(10, hidRowIndex, true)
  iview.setUint32(14, hnidRows, true)
  sortedCols.forEach((column, i) => {
    const base = 22 + i * 8
    iview.setUint32(base, ((column.id << 16) | column.type) >>> 0, true)
    iview.setUint16(base + 4, column.offset, true)
    info[base + 6] = column.size
    info[base + 7] = column.iBit
  })
  allocations[0] = info
  return { heap: buildHeap(0x7c, 0, allocations), subnodes }
}

interface BlockRecord { bid: number; ib: number; cb: number; bytes: Uint8Array }
interface NodeRecord { nid: number; bidData: number; bidSub: number; nidParent: number }

class PstWriter {
  readonly fourK: boolean
  readonly crypt: number
  readonly compress: boolean
  readonly blocks: BlockRecord[] = []
  readonly nodes: NodeRecord[] = []
  private bidCounter = 1
  private pending: Array<Promise<void>> = []

  constructor(fourK: boolean, crypt: number, compress: boolean) {
    this.fourK = fourK
    this.crypt = crypt
    this.compress = compress
  }

  get maxBlockData(): number {
    return this.fourK ? 4096 * 4 - 24 : 8192 - 16
  }

  private addBlock(data: Uint8Array, internal: boolean): number {
    const bid = this.bidCounter++ * 4 + (internal ? 2 : 0)
    let encoded = data
    if (!internal) {
      if (this.crypt === 1) encoded = cryptPermute(data, true)
      else if (this.crypt === 2) encoded = cryptCyclic(data, bid % 0x100000000)
    }
    const record: BlockRecord = { bid, ib: 0, cb: encoded.length, bytes: encoded }
    this.blocks.push(record)
    if (this.fourK && this.compress && !internal && data.length > 64) {
      this.pending.push(zlib(encoded).then(compressed => {
        if (compressed.length < encoded.length) {
          ;(record as BlockRecord & { inflated?: number }).inflated = encoded.length
          record.bytes = compressed
          record.cb = compressed.length
        }
      }))
    }
    return bid
  }

  addData(data: Uint8Array): number {
    if (data.length <= this.maxBlockData) return this.addBlock(data, false)
    const bids: number[] = []
    for (let offset = 0; offset < data.length; offset += this.maxBlockData) bids.push(this.addBlock(data.subarray(offset, offset + this.maxBlockData), false))
    const xblock = new Uint8Array(8 + bids.length * 8)
    const view = new DataView(xblock.buffer)
    xblock[0] = 1
    xblock[1] = 1
    view.setUint16(2, bids.length, true)
    view.setUint32(4, data.length, true)
    bids.forEach((bid, i) => view.setBigUint64(8 + i * 8, BigInt(bid), true))
    return this.addBlock(xblock, true)
  }

  addSubnodes(subnodes: SubnodeData[]): number {
    if (subnodes.length === 0) return 0
    const entries = subnodes.map(sub => ({ nid: sub.nid, bidData: this.addData(sub.data), bidSub: this.addSubnodes(sub.subnodes ?? []) }))
    entries.sort((a, b) => a.nid - b.nid)
    const sl = new Uint8Array(8 + entries.length * 24)
    const view = new DataView(sl.buffer)
    sl[0] = 2
    sl[1] = 0
    view.setUint16(2, entries.length, true)
    entries.forEach((entry, i) => {
      view.setBigUint64(8 + i * 24, BigInt(entry.nid), true)
      view.setBigUint64(16 + i * 24, BigInt(entry.bidData), true)
      view.setBigUint64(24 + i * 24, BigInt(entry.bidSub), true)
    })
    return this.addBlock(sl, true)
  }

  addNode(nid: number, data: Uint8Array, subnodes: SubnodeData[], nidParent = 0): void {
    this.nodes.push({ nid, bidData: this.addData(data), bidSub: this.addSubnodes(subnodes), nidParent })
  }

  async finish(): Promise<void> {
    await Promise.all(this.pending)
  }
}

async function zlib(data: Uint8Array): Promise<Uint8Array> {
  return pipeBytes(data, new CompressionStream('deflate'))
}

const NID_ROOT = 0x122

function folderPcProps(name: string, contentCount: number, hasSub: boolean): PstProps {
  return {
    0x3001: { type: PT_UNICODE, value: name },
    0x3602: { type: PT_LONG, value: contentCount },
    0x360a: { type: PT_BOOLEAN, value: hasSub },
  }
}

/** Builds a minimal Unicode PST/OST with the given folder tree under the root folder. */
export async function buildPst(options: PstBuildOptions): Promise<Uint8Array> {
  const fourK = options.variant === 'unicode-4k'
  const cryptMethod = options.crypt === 'permute' ? 1 : options.crypt === 'cyclic' ? 2 : 0
  const writer = new PstWriter(fourK, cryptMethod, options.compress ?? false)
  let folderCounter = 0x400
  let messageCounter = 0x10000

  const store: PstProps = { 0x3001: { type: PT_UNICODE, value: 'Test store' } }
  if (options.password) store[0x67ff] = { type: PT_LONG, value: options.password }
  const storePc = buildPc(store)
  writer.addNode(0x21, storePc.heap, storePc.subnodes)

  const folderColumns: TcColumn[] = [{ id: 0x3001, type: PT_UNICODE }, { id: 0x3602, type: PT_LONG }]
  const contentsColumns: TcColumn[] = [
    { id: 0x0037, type: PT_UNICODE }, { id: 0x0042, type: PT_UNICODE }, { id: 0x0e06, type: PT_SYSTIME }, { id: 0x0e07, type: PT_LONG },
  ]

  const writeFolder = (nid: number, spec: PstFolderSpec, parent: number) => {
    const children = (spec.folders ?? []).map(child => ({ spec: child, nid: ((folderCounter++ << 5) | 0x02) >>> 0 }))
    const messages = spec.messages ?? []
    const pc = buildPc(folderPcProps(spec.name, messages.length, children.length > 0))
    writer.addNode(nid, pc.heap, pc.subnodes, parent)
    const hierarchy = buildTc(folderColumns, children.map(child => ({
      rowId: child.nid,
      values: { 0x3001: { type: PT_UNICODE, value: child.spec.name }, 0x3602: { type: PT_LONG, value: (child.spec.messages ?? []).length } },
    })))
    writer.addNode(((nid & ~0x1f) | 0x0d) >>> 0, hierarchy.heap, hierarchy.subnodes, nid)
    const messageRows: TcRow[] = []
    for (const message of messages) {
      const msgNid = ((messageCounter++ << 5) | 0x04) >>> 0
      const preview: PstProps = {}
      for (const id of [0x0037, 0x0042, 0x0e06]) if (message.props[id]) preview[id] = message.props[id]
      messageRows.push({ rowId: msgNid, values: preview })
      if (!options.omitMessageNodes) writeMessage(msgNid, message, nid)
    }
    const contents = buildTc(contentsColumns, messageRows)
    writer.addNode(((nid & ~0x1f) | 0x0e) >>> 0, contents.heap, contents.subnodes, nid)
    for (const child of children) writeFolder(child.nid, child.spec, nid)
  }

  const writeMessage = (nid: number, message: PstMessageSpec, parent: number) => {
    const ids = new SubnodeAllocator()
    const pc = buildPc(message.props, ids)
    const subnodes = [...pc.subnodes]
    const recipients = message.recipients ?? []
    const recipientColumns = uniqueColumns(recipients)
    const recipientTable = buildTc(recipientColumns, recipients.map((values, i) => ({ rowId: i + 1, values })))
    subnodes.push({ nid: 0x692, data: recipientTable.heap, subnodes: recipientTable.subnodes })
    const attachments = message.attachments ?? []
    if (attachments.length > 0) {
      const rows: TcRow[] = []
      attachments.forEach(props => {
        const attachNid = ((0x8000 + rows.length) << 5 | 0x05) >>> 0
        const attachPc = buildPc(props)
        subnodes.push({ nid: attachNid, data: attachPc.heap, subnodes: attachPc.subnodes })
        const preview: PstProps = {}
        for (const id of [0x3704, 0x3707, 0x0e20]) if (props[id]) preview[id] = props[id]
        rows.push({ rowId: attachNid, values: preview })
      })
      const table = buildTc([{ id: 0x3704, type: PT_UNICODE }, { id: 0x3707, type: PT_UNICODE }, { id: 0x0e20, type: PT_LONG }], rows)
      subnodes.push({ nid: 0x671, data: table.heap, subnodes: table.subnodes })
    }
    writer.addNode(nid, pc.heap, subnodes, parent)
  }

  const root: PstFolderSpec = { name: '', folders: options.folders }
  writeFolder(NID_ROOT, root, NID_ROOT)
  await writer.finish()
  return layout(writer, options, fourK)
}

function uniqueColumns(rows: PstProps[]): TcColumn[] {
  const map = new Map<number, number>()
  for (const row of rows) for (const [id, prop] of Object.entries(row)) map.set(Number(id), prop.type)
  return [...map.entries()].map(([id, type]) => ({ id, type }))
}

function alignUp(value: number, alignment: number): number {
  return Math.ceil(value / alignment) * alignment
}

function layout(writer: PstWriter, options: PstBuildOptions, fourK: boolean): Uint8Array {
  const pageSize = fourK ? 4096 : 512
  const trailerSize = fourK ? 24 : 16
  const blockAlign = fourK ? 512 : 64
  let offset = alignUp(564, pageSize)
  const blockOffsets: number[] = []
  for (const block of writer.blocks) {
    block.ib = offset
    blockOffsets.push(offset)
    offset += alignUp(block.cb + trailerSize, blockAlign)
  }
  offset = alignUp(offset, pageSize)

  const capacity = fourK ? 4056 : 488
  const pages: Array<{ ib: number; bytes: Uint8Array }> = []
  let pageBid = 0x100000
  const writePages = (ptype: number, entrySize: number, entries: Array<{ key: number; bytes: Uint8Array }>): number => {
    const perPage = Math.floor(capacity / entrySize)
    const makePage = (items: Array<{ bytes: Uint8Array }>, level: number, size: number): number => {
      const page = new Uint8Array(pageSize)
      const view = new DataView(page.buffer)
      items.forEach((item, i) => page.set(item.bytes, i * size))
      if (fourK) {
        view.setUint16(4056, items.length, true)
        view.setUint16(4058, Math.floor(capacity / size), true)
        page[4060] = size
        page[4061] = level
        page[4072] = ptype
        page[4073] = ptype
        view.setBigUint64(4080, BigInt(pageBid), true)
      } else {
        page[488] = items.length
        page[489] = Math.floor(capacity / size)
        page[490] = size
        page[491] = level
        page[496] = ptype
        page[497] = ptype
        view.setBigUint64(504, BigInt(pageBid), true)
      }
      pageBid += 4
      const ib = offset
      offset += pageSize
      pages.push({ ib, bytes: page })
      return ib
    }
    const sorted = [...entries].sort((a, b) => a.key - b.key)
    if (sorted.length <= perPage) return makePage(sorted, 0, entrySize)
    const branches: Array<{ key: number; bytes: Uint8Array }> = []
    for (let i = 0; i < sorted.length; i += perPage) {
      const chunk = sorted.slice(i, i + perPage)
      const ib = makePage(chunk, 0, entrySize)
      const entry = new Uint8Array(24)
      const view = new DataView(entry.buffer)
      view.setBigUint64(0, BigInt(chunk[0].key), true)
      view.setBigUint64(8, BigInt(pageBid - 4), true)
      view.setBigUint64(16, BigInt(ib), true)
      branches.push({ key: chunk[0].key, bytes: entry })
    }
    if (branches.length > Math.floor(capacity / 24)) throw new Error('Test PST builder supports two B-tree levels only')
    return makePage(branches, 1, 24)
  }

  const bbtRoot = writePages(0x80, 24, writer.blocks.map(block => {
    const bytes = new Uint8Array(24)
    const view = new DataView(bytes.buffer)
    view.setBigUint64(0, BigInt(block.bid), true)
    view.setBigUint64(8, BigInt(block.ib), true)
    view.setUint16(16, block.cb, true)
    view.setUint16(18, 1, true)
    return { key: block.bid, bytes }
  }))
  const nbtRoot = writePages(0x81, 32, writer.nodes.map(node => {
    const bytes = new Uint8Array(32)
    const view = new DataView(bytes.buffer)
    view.setBigUint64(0, BigInt(node.nid), true)
    view.setBigUint64(8, BigInt(node.bidData), true)
    view.setBigUint64(16, BigInt(node.bidSub), true)
    view.setUint32(24, node.nidParent, true)
    return { key: node.nid, bytes }
  }))

  const out = new Uint8Array(offset)
  const view = new DataView(out.buffer)
  out.set([0x21, 0x42, 0x44, 0x4e], 0)
  const client = options.client ?? 'SM'
  out[8] = client.charCodeAt(0)
  out[9] = client.charCodeAt(1)
  view.setUint16(10, fourK ? 36 : 23, true)
  view.setUint16(12, 19, true)
  out[14] = 1
  out[15] = 1
  view.setBigUint64(184, BigInt(out.length), true)
  view.setBigUint64(216, BigInt(pageBid), true)
  view.setBigUint64(224, BigInt(nbtRoot), true)
  view.setBigUint64(232, BigInt(pageBid), true)
  view.setBigUint64(240, BigInt(bbtRoot), true)
  out[512] = 0x80
  out[513] = options.cryptByte ?? writer.crypt

  writer.blocks.forEach((block, i) => {
    const ib = blockOffsets[i]
    out.set(block.bytes, ib)
    const total = alignUp(block.cb + trailerSize, blockAlign)
    const trailer = ib + total - trailerSize
    view.setUint16(trailer, block.cb, true)
    view.setBigUint64(trailer + 8, BigInt(block.bid), true)
    if (fourK) view.setUint16(trailer + 18, (block as BlockRecord & { inflated?: number }).inflated ?? block.cb, true)
  })
  for (const page of pages) out.set(page.bytes, page.ib)
  return out
}

export const PST_TAG = { UNICODE: PT_UNICODE, LONG: PT_LONG, BOOLEAN: PT_BOOLEAN, SYSTIME: PT_SYSTIME, BINARY: PT_BINARY } as const

/** Convenience: a store with an Inbox holding the given messages. */
export function simpleMessage(subject: string, options: { headers?: string; body?: string; from?: string; date?: Date; attachments?: PstProps[]; recipients?: PstProps[] } = {}): PstMessageSpec {
  const props: PstProps = {
    0x001a: { type: PT_UNICODE, value: 'IPM.Note' },
    0x0037: { type: PT_UNICODE, value: subject },
    0x0042: { type: PT_UNICODE, value: options.from ?? 'Alice Example' },
    0x0c1a: { type: PT_UNICODE, value: options.from ?? 'Alice Example' },
    0x0c1f: { type: PT_UNICODE, value: 'alice@example.com' },
    0x0c1e: { type: PT_UNICODE, value: 'SMTP' },
    0x0e06: { type: PT_SYSTIME, value: options.date ?? new Date('2024-03-01T10:00:00Z') },
    0x0e04: { type: PT_UNICODE, value: 'Bob Example' },
  }
  if (options.headers !== undefined) props[0x007d] = { type: PT_UNICODE, value: options.headers }
  if (options.body !== undefined) props[0x1000] = { type: PT_UNICODE, value: options.body }
  return { props, attachments: options.attachments, recipients: options.recipients }
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  return concat(parts)
}
