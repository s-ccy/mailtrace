import { u16, u32 } from '../binary'
import { PT } from '../mapi'
import type { MapiValue, PropertySource } from '../mapi'
import { ParseError } from '../types'
import type { PstNdb, SubnodeEntry } from './ndb'

export const HN_CLIENT_PC = 0xbc
export const HN_CLIENT_TC = 0x7c
export const HN_CLIENT_BTH = 0xb5

const INLINE_PC_TYPES = new Set<number>([PT.SHORT, PT.LONG, PT.FLOAT, PT.ERROR, PT.BOOLEAN])
const FIXED_SIZES: Record<number, number> = {
  [PT.SHORT]: 2, [PT.LONG]: 4, [PT.FLOAT]: 4, [PT.ERROR]: 4, [PT.BOOLEAN]: 1,
  [PT.DOUBLE]: 8, [PT.CURRENCY]: 8, [PT.APPTIME]: 8, [PT.LONGLONG]: 8, [PT.SYSTIME]: 8,
}

function corrupt(message: string): ParseError {
  return new ParseError('pst.ltp-corrupt', `${message} The file is corrupt or uses an unsupported variant.`)
}

/** Heap-on-node ([MS-PST] 2.3.1): variable-size allocations addressed by HID across a node's blocks. */
export class HeapOnNode {
  readonly ndb: PstNdb
  readonly blocks: Uint8Array[]
  readonly subnodes: Map<number, SubnodeEntry>
  readonly clientSig: number
  readonly userRoot: number
  /** Maximum bytes read for one value stored in a subnode (large bodies). */
  readonly maxValueBytes: number

  private constructor(ndb: PstNdb, blocks: Uint8Array[], subnodes: Map<number, SubnodeEntry>, maxValueBytes: number) {
    this.ndb = ndb
    this.blocks = blocks
    this.subnodes = subnodes
    this.maxValueBytes = maxValueBytes
    const first = blocks[0]
    if (!first || first.length < 12 || first[2] !== 0xec) throw corrupt('A heap-on-node header signature (0xEC) is missing.')
    this.clientSig = first[3]
    this.userRoot = u32(first, 4)
  }

  static async open(ndb: PstNdb, bidData: number, bidSub: number, maxValueBytes = 64 * 1024 * 1024): Promise<HeapOnNode> {
    const blocks = await ndb.readNodeBlocks(bidData)
    const subnodes = await ndb.readSubnodes(bidSub)
    return new HeapOnNode(ndb, blocks, subnodes, maxValueBytes)
  }

  /** Returns the bytes of a heap allocation. */
  get(hid: number): Uint8Array {
    if (hid === 0) return new Uint8Array(0)
    if ((hid & 0x1f) !== 0) throw corrupt(`Value reference 0x${hid.toString(16)} is not a heap identifier.`)
    const fourK = this.ndb.header.variant === 'unicode-4k'
    const index = fourK ? (hid >>> 5) & 0x3fff : (hid >>> 5) & 0x7ff
    const blockIndex = fourK ? hid >>> 19 : hid >>> 16
    const block = this.blocks[blockIndex]
    if (!block || index === 0) throw corrupt(`Heap reference 0x${hid.toString(16)} points to a missing heap block.`)
    const pageMap = u16(block, 0)
    if (pageMap + 4 > block.length) throw corrupt('A heap page map lies outside its block.')
    const count = u16(block, pageMap)
    if (index > count || pageMap + 4 + (count + 1) * 2 > block.length) throw corrupt(`Heap reference 0x${hid.toString(16)} is outside the heap page map.`)
    const start = u16(block, pageMap + 4 + (index - 1) * 2)
    const end = u16(block, pageMap + 4 + index * 2)
    if (end < start || end > block.length) throw corrupt('A heap allocation has invalid bounds.')
    return block.subarray(start, end)
  }

  /** Resolves an HNID: a heap allocation (HID) or a subnode holding the value. */
  async resolve(hnid: number): Promise<Uint8Array> {
    if ((hnid & 0x1f) === 0) return this.get(hnid)
    const sub = this.subnodes.get(hnid)
    if (!sub) throw corrupt(`Subnode 0x${hnid.toString(16)} referenced by a property is missing.`)
    return this.ndb.readNodeData(sub.bidData, this.maxValueBytes)
  }
}

export interface BthRecord {
  key: Uint8Array
  data: Uint8Array
}

/** Reads every leaf record of a BTH ([MS-PST] 2.3.2). */
export function readBth(heap: HeapOnNode, hid: number): { keySize: number; dataSize: number; records: BthRecord[] } {
  const header = heap.get(hid)
  if (header.length < 8 || header[0] !== HN_CLIENT_BTH) throw corrupt('A BTH header is invalid.')
  const keySize = header[1]
  const dataSize = header[2]
  const levels = header[3]
  const root = u32(header, 4)
  const records: BthRecord[] = []
  if (keySize === 0 || keySize > 16) throw corrupt('A BTH key size is invalid.')
  const visit = (current: number, level: number, depth: number) => {
    if (current === 0) return
    if (depth > 8) throw corrupt('A BTH is too deep.')
    const data = heap.get(current)
    const size = level > 0 ? keySize + 4 : keySize + dataSize
    for (let offset = 0; offset + size <= data.length; offset += size) {
      if (level > 0) visit(u32(data, offset + keySize), level - 1, depth + 1)
      else records.push({ key: data.subarray(offset, offset + keySize), data: data.subarray(offset + keySize, offset + size) })
    }
  }
  visit(root, levels, 0)
  return { keySize, dataSize, records }
}

/** Property context ([MS-PST] 2.3.3): a node's properties as a lazy MAPI property source. */
export class PropertyContext implements PropertySource {
  readonly heap: HeapOnNode
  private readonly entries = new Map<number, { type: number; value: number }>()

  constructor(heap: HeapOnNode) {
    if (heap.clientSig !== HN_CLIENT_PC) throw corrupt('A node expected to hold properties is not a property context.')
    this.heap = heap
    const { keySize, dataSize, records } = readBth(heap, heap.userRoot)
    if (keySize !== 2 || dataSize !== 6) throw corrupt('A property context has unexpected record sizes.')
    for (const record of records) this.entries.set(u16(record.key, 0), { type: u16(record.data, 0), value: u32(record.data, 2) })
  }

  static async open(ndb: PstNdb, bidData: number, bidSub: number, maxValueBytes?: number): Promise<PropertyContext> {
    return new PropertyContext(await HeapOnNode.open(ndb, bidData, bidSub, maxValueBytes))
  }

  ids(): number[] {
    return [...this.entries.keys()]
  }

  has(id: number): boolean {
    return this.entries.has(id)
  }

  async read(id: number): Promise<MapiValue | undefined> {
    const entry = this.entries.get(id)
    if (!entry) return undefined
    if (INLINE_PC_TYPES.has(entry.type)) {
      const data = new Uint8Array(4)
      new DataView(data.buffer).setUint32(0, entry.value, true)
      return { type: entry.type, data }
    }
    return { type: entry.type, data: await this.heap.resolve(entry.value) }
  }
}

export interface TableColumn {
  tag: number
  id: number
  type: number
  offset: number
  size: number
  cebBit: number
}

/** Table context ([MS-PST] 2.3.4): rows of folder hierarchies, contents, recipients and attachments. */
export class TableContext {
  readonly heap: HeapOnNode
  readonly columns: TableColumn[]
  readonly rowSize: number
  private readonly cebOffset: number
  private readonly rowIndexes: number[]
  private readonly hnidRows: number
  private rowBlocks: Uint8Array[] = []
  private rowsPerBlock = 0

  private constructor(heap: HeapOnNode) {
    if (heap.clientSig !== HN_CLIENT_TC) throw corrupt('A node expected to hold a table is not a table context.')
    this.heap = heap
    const info = heap.get(heap.userRoot)
    if (info.length < 22 || info[0] !== HN_CLIENT_TC) throw corrupt('A table header (TCINFO) is invalid.')
    const columnCount = info[1]
    this.cebOffset = u16(info, 2 + 2 * 2)
    this.rowSize = u16(info, 2 + 3 * 2)
    const hidRowIndex = u32(info, 10)
    this.columns = []
    if (22 + columnCount * 8 > info.length) throw corrupt('A table header lists more columns than it contains.')
    for (let i = 0; i < columnCount; i++) {
      const offset = 22 + i * 8
      const tag = u32(info, offset)
      this.columns.push({ tag, id: tag >>> 16, type: tag & 0xffff, offset: u16(info, offset + 4), size: info[offset + 6], cebBit: info[offset + 7] })
    }
    const index = hidRowIndex === 0 ? { records: [] as BthRecord[], dataSize: 4 } : readBth(heap, hidRowIndex)
    this.rowIndexes = index.records
      .map(record => (index.dataSize >= 4 ? u32(record.data, 0) : u16(record.data, 0)))
      .sort((a, b) => a - b)
    this.hnidRows = u32(info, 14)
  }

  static async open(ndb: PstNdb, bidData: number, bidSub: number): Promise<TableContext> {
    const table = new TableContext(await HeapOnNode.open(ndb, bidData, bidSub))
    await table.loadRows()
    return table
  }

  private async loadRows(): Promise<void> {
    if (this.hnidRows === 0 || this.rowIndexes.length === 0 || this.rowSize === 0) return
    if ((this.hnidRows & 0x1f) === 0) {
      this.rowBlocks = [this.heap.get(this.hnidRows)]
    } else {
      const sub = this.heap.subnodes.get(this.hnidRows)
      if (!sub) throw corrupt('The table row data subnode is missing.')
      this.rowBlocks = await this.heap.ndb.readNodeBlocks(sub.bidData)
    }
    this.rowsPerBlock = this.rowBlocks.length > 1 ? Math.floor(this.rowBlocks[0].length / this.rowSize) : Number.MAX_SAFE_INTEGER
  }

  get rowCount(): number {
    return this.rowIndexes.length
  }

  /** Returns row `position` (in row-index order) as a property source. */
  row(position: number): TableRow {
    const index = this.rowIndexes[position]
    const blockIndex = Math.floor(index / this.rowsPerBlock)
    const block = this.rowBlocks[blockIndex]
    const offset = (index - blockIndex * this.rowsPerBlock) * this.rowSize
    if (!block || offset + this.rowSize > block.length) throw corrupt(`Table row ${index} lies outside the row data.`)
    return new TableRow(this, block.subarray(offset, offset + this.rowSize), this.cebOffset)
  }
}

export class TableRow implements PropertySource {
  readonly table: TableContext
  readonly data: Uint8Array
  private readonly cebOffset: number

  constructor(table: TableContext, data: Uint8Array, cebOffset: number) {
    this.table = table
    this.data = data
    this.cebOffset = cebOffset
  }

  get rowId(): number {
    return u32(this.data, 0)
  }

  private column(id: number): TableColumn | undefined {
    const column = this.table.columns.find(item => item.id === id)
    if (!column) return undefined
    const byte = this.data[this.cebOffset + (column.cebBit >> 3)]
    return byte !== undefined && (byte & (1 << (7 - (column.cebBit & 7)))) !== 0 ? column : undefined
  }

  has(id: number): boolean {
    return this.column(id) !== undefined
  }

  async read(id: number): Promise<MapiValue | undefined> {
    const column = this.column(id)
    if (!column) return undefined
    if (column.offset + column.size > this.data.length) throw corrupt('A table cell lies outside its row.')
    const cell = this.data.subarray(column.offset, column.offset + column.size)
    if (FIXED_SIZES[column.type] !== undefined) return { type: column.type, data: cell }
    return { type: column.type, data: await this.table.heap.resolve(u32(cell, 0)) }
  }
}
