import { u16, u32, u64 } from '../binary'
import { formatBytes } from '../common'
import type { ByteSource } from '../types'
import { ParseError } from '../types'
import { cryptCyclic, cryptPermute, NDB_CRYPT_CYCLIC, NDB_CRYPT_EDPCRYPTED, NDB_CRYPT_NONE, NDB_CRYPT_PERMUTE } from './crypt'

export type PstVariant = 'ansi' | 'unicode' | 'unicode-4k'

export interface PstHeader {
  variant: PstVariant
  /** wMagicClient: 'SM' (PST), 'SO' (OST) or 'AB' (PAB). */
  client: string
  version: number
  cryptMethod: number
  fileEof: number
  nbtRoot: { bid: number; ib: number }
  bbtRoot: { bid: number; ib: number }
}

export interface NodeEntry {
  nid: number
  bidData: number
  bidSub: number
  nidParent: number
}

export interface BlockEntry {
  bid: number
  ib: number
  cb: number
}

export interface SubnodeEntry {
  nid: number
  bidData: number
  bidSub: number
}

const PTYPE_BBT = 0x80
const PTYPE_NBT = 0x81
const MAX_TREE_DEPTH = 12
const PAGE_CACHE_LIMIT = 1024

/** Reads the PST/OST file header ([MS-PST] 2.2.2.6). */
export function readPstHeader(bytes: Uint8Array, fileSize: number): PstHeader {
  if (bytes.length < 512 || bytes[0] !== 0x21 || bytes[1] !== 0x42 || bytes[2] !== 0x44 || bytes[3] !== 0x4e) {
    throw new ParseError('pst.signature', 'The file does not start with the PST/OST signature "!BDN".')
  }
  const client = String.fromCharCode(bytes[8], bytes[9])
  const version = u16(bytes, 10)
  if (client === 'AB') throw new ParseError('pst.pab', 'This is a Personal Address Book (.pab) file, which contains contacts rather than email messages.')
  let header: PstHeader
  if (version === 14 || version === 15) {
    header = {
      variant: 'ansi', client, version,
      cryptMethod: bytes[461],
      fileEof: u32(bytes, 168),
      nbtRoot: { bid: u32(bytes, 184), ib: u32(bytes, 188) },
      bbtRoot: { bid: u32(bytes, 192), ib: u32(bytes, 196) },
    }
    if (bytes[460] !== 0x80) throw new ParseError('pst.header-corrupt', 'The ANSI PST header sentinel is missing; the header is corrupt.')
  } else if (version >= 23) {
    if (version > 37) throw new ParseError('pst.version', `PST/OST data format version ${version} is not recognised. MailTrace supports ANSI (14/15), Unicode (23) and the 4 KiB-page OST layout (36).`)
    header = {
      variant: version === 36 || version === 37 ? 'unicode-4k' : 'unicode', client, version,
      cryptMethod: bytes[513],
      fileEof: u64(bytes, 184),
      nbtRoot: { bid: u64(bytes, 216), ib: u64(bytes, 224) },
      bbtRoot: { bid: u64(bytes, 232), ib: u64(bytes, 240) },
    }
    if (bytes[512] !== 0x80) throw new ParseError('pst.header-corrupt', 'The Unicode PST header sentinel is missing; the header is corrupt.')
  } else {
    throw new ParseError('pst.version', `PST/OST data format version ${version} is not supported. MailTrace reads ANSI (14/15), Unicode (23) and the 4 KiB-page OST layout (36).`)
  }
  if (header.cryptMethod === NDB_CRYPT_EDPCRYPTED) {
    throw new ParseError('pst.encrypted', 'The data in this file is protected with Windows Information Protection / EDP encryption (bCryptMethod 0x10). MailTrace cannot read protected data; export the messages from Outlook as .eml or .msg instead.')
  }
  if (![NDB_CRYPT_NONE, NDB_CRYPT_PERMUTE, NDB_CRYPT_CYCLIC].includes(header.cryptMethod)) {
    throw new ParseError('pst.crypt-unknown', `Unknown block encoding method 0x${header.cryptMethod.toString(16)}; the file may be corrupt or use an unsupported variant.`)
  }
  if (header.fileEof > fileSize) {
    throw new ParseError('pst.truncated', `The header says the file is ${formatBytes(header.fileEof)} but only ${formatBytes(fileSize)} are present. The file is truncated (incomplete copy or download).`)
  }
  return header
}

function alignUp(value: number, alignment: number): number {
  return Math.ceil(value / alignment) * alignment
}

function clearBit0(bid: number): number {
  return bid - (bid % 2)
}

export function isInternalBid(bid: number): boolean {
  return Math.floor(bid / 2) % 2 === 1
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new ParseError('pst.compression-unsupported', 'This OST uses compressed 4 KiB-page blocks, but this browser does not provide DecompressionStream, so the blocks cannot be decompressed.')
  }
  const zlib = data.length >= 2 && (data[0] & 0x0f) === 8 && ((data[0] << 8) | data[1]) % 31 === 0
  return pipeBytes(data, new DecompressionStream(zlib ? 'deflate' : 'deflate-raw'))
}

/** Pushes bytes through a transform stream without relying on Blob.stream() or Response. */
export async function pipeBytes(data: Uint8Array, transform: { readable: ReadableStream<Uint8Array>; writable: WritableStream<BufferSource> }): Promise<Uint8Array> {
  const input = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(data as Uint8Array<ArrayBuffer>)
      controller.close()
    },
  })
  const reader = input.pipeThrough(transform).getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    total += value.length
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

/** Node Database layer ([MS-PST] 2.2): B-tree lookups, block decoding and subnode trees. */
export class PstNdb {
  readonly source: ByteSource
  readonly header: PstHeader
  readonly unicode: boolean
  readonly pageSize: number
  /** Number of compressed blocks inflated, for reporting. */
  compressedBlocks = 0
  private readonly pageCache = new Map<number, Uint8Array>()

  constructor(source: ByteSource, header: PstHeader) {
    this.source = source
    this.header = header
    this.unicode = header.variant !== 'ansi'
    this.pageSize = header.variant === 'unicode-4k' ? 4096 : 512
  }

  static async open(source: ByteSource): Promise<PstNdb> {
    const head = await source.read(0, 564)
    return new PstNdb(source, readPstHeader(head, source.size))
  }

  private async readExact(ib: number, length: number, label: string): Promise<Uint8Array> {
    if (ib < 0 || length < 0 || ib + length > this.source.size) {
      throw new ParseError('pst.truncated', `The ${label} at offset ${ib} lies beyond the end of the file; the file is truncated or corrupt.`)
    }
    const bytes = await this.source.read(ib, length)
    if (bytes.length < length) throw new ParseError('pst.truncated', `The ${label} at offset ${ib} could not be read completely; the file is truncated.`)
    return bytes
  }

  private async readPage(ib: number, expectedType: number): Promise<Uint8Array> {
    const cached = this.pageCache.get(ib)
    if (cached) return cached
    const page = await this.readExact(ib, this.pageSize, 'B-tree page')
    const typeOffset = this.header.variant === 'unicode-4k' ? 4072 : this.unicode ? 496 : 500
    if (page[typeOffset] !== expectedType || page[typeOffset + 1] !== expectedType) {
      throw new ParseError('pst.page-corrupt', `A ${expectedType === PTYPE_NBT ? 'node' : 'block'} B-tree page at offset ${ib} has an invalid type marker; the file is corrupt.`)
    }
    if (this.pageCache.size >= PAGE_CACHE_LIMIT) this.pageCache.clear()
    this.pageCache.set(ib, page)
    return page
  }

  private pageMeta(page: Uint8Array): { count: number; entrySize: number; level: number; capacity: number } {
    if (this.header.variant === 'unicode-4k') return { count: u16(page, 4056), entrySize: page[4060], level: page[4061], capacity: 4056 }
    if (this.unicode) return { count: page[488], entrySize: page[490], level: page[491], capacity: 488 }
    return { count: page[496], entrySize: page[498], level: page[499], capacity: 496 }
  }

  private int(bytes: Uint8Array, offset: number): number {
    return this.unicode ? u64(bytes, offset) : u32(bytes, offset)
  }

  private get idSize(): number {
    return this.unicode ? 8 : 4
  }

  /** Walks a B-tree to the leaf entry with `key`, returning its offset in the leaf page. */
  private async search(root: { ib: number }, key: number, type: number): Promise<{ page: Uint8Array; offset: number } | undefined> {
    let ib = root.ib
    for (let depth = 0; depth < MAX_TREE_DEPTH; depth++) {
      const page = await this.readPage(ib, type)
      const { count, entrySize, level, capacity } = this.pageMeta(page)
      if (entrySize === 0 || count * entrySize > capacity) throw new ParseError('pst.page-corrupt', `A B-tree page at offset ${ib} has inconsistent entry counts; the file is corrupt.`)
      if (level === 0) {
        for (let i = 0; i < count; i++) {
          const offset = i * entrySize
          const entryKey = this.int(page, offset)
          if ((type === PTYPE_BBT ? clearBit0(entryKey) : entryKey) === key) return { page, offset }
        }
        return undefined
      }
      let next = -1
      for (let i = 0; i < count; i++) {
        const entryKey = this.int(page, i * entrySize)
        if (entryKey <= key) next = this.int(page, i * entrySize + this.idSize * 2)
        else break
      }
      if (next === -1) return undefined
      ib = next
    }
    throw new ParseError('pst.tree-depth', 'A B-tree is deeper than expected; the file is corrupt.')
  }

  async lookupNode(nid: number): Promise<NodeEntry | undefined> {
    const hit = await this.search(this.header.nbtRoot, nid, PTYPE_NBT)
    if (!hit) return undefined
    const s = this.idSize
    return {
      nid,
      bidData: this.int(hit.page, hit.offset + s),
      bidSub: this.int(hit.page, hit.offset + 2 * s),
      nidParent: u32(hit.page, hit.offset + 3 * s),
    }
  }

  async lookupBlock(bid: number): Promise<BlockEntry | undefined> {
    const key = clearBit0(bid)
    const hit = await this.search(this.header.bbtRoot, key, PTYPE_BBT)
    if (!hit) return undefined
    const s = this.idSize
    return { bid: key, ib: this.int(hit.page, hit.offset + s), cb: u16(hit.page, hit.offset + 2 * s) }
  }

  /** Reads and decodes one block (decrypted and, for 4 KiB-page OSTs, decompressed). */
  async readBlock(bid: number): Promise<Uint8Array> {
    const entry = await this.lookupBlock(bid)
    if (!entry) throw new ParseError('pst.block-missing', `Block ${bid} referenced by the file is missing from the block index; the file is corrupt or incomplete.`)
    const variant = this.header.variant
    const trailerSize = variant === 'unicode-4k' ? 24 : this.unicode ? 16 : 12
    const alignment = variant === 'unicode-4k' ? 512 : 64
    const total = alignUp(entry.cb + trailerSize, alignment)
    const raw = await this.readExact(entry.ib, total, 'data block')
    const trailer = total - trailerSize
    if (u16(raw, trailer) !== entry.cb) {
      throw new ParseError('pst.block-corrupt', `Block ${bid} at offset ${entry.ib} has a size that does not match the block index; the file is corrupt.`)
    }
    let data: Uint8Array = raw.slice(0, entry.cb)
    const internal = isInternalBid(bid)
    let inflated = entry.cb
    if (variant === 'unicode-4k') inflated = u16(raw, trailer + 18)
    const compressed = variant === 'unicode-4k' && inflated > entry.cb
    if (compressed) {
      try {
        data = await inflate(data)
      } catch (error) {
        if (error instanceof ParseError) throw error
        throw new ParseError('pst.decompress-failed', `Compressed block ${bid} could not be decompressed (${error instanceof Error ? error.message : String(error)}). The OST variant may not be supported.`)
      }
      this.compressedBlocks++
    }
    if (!internal) {
      if (this.header.cryptMethod === NDB_CRYPT_PERMUTE) data = cryptPermute(data)
      else if (this.header.cryptMethod === NDB_CRYPT_CYCLIC) data = cryptCyclic(data, entry.bid % 0x100000000)
    }
    return data
  }

  /** Returns the data blocks of a node, following XBLOCK/XXBLOCK trees ([MS-PST] 2.2.2.8.3.2). */
  async readNodeBlocks(bid: number, limitBytes = Infinity): Promise<Uint8Array[]> {
    if (bid === 0) return []
    if (!isInternalBid(bid)) return [await this.readBlock(bid)]
    const blocks: Uint8Array[] = []
    let total = 0
    const visit = async (current: number, depth: number) => {
      if (depth > 2) throw new ParseError('pst.xblock-depth', 'A data tree is deeper than XXBLOCK; the file is corrupt.')
      const data = await this.readBlock(current)
      if (!isInternalBid(current)) {
        blocks.push(data)
        total += data.length
        return
      }
      if (data[0] !== 0x01 || (data[1] !== 1 && data[1] !== 2)) throw new ParseError('pst.xblock-corrupt', `Block ${current} is not a valid XBLOCK/XXBLOCK; the file is corrupt.`)
      const count = u16(data, 2)
      if (8 + count * this.idSize > data.length) throw new ParseError('pst.xblock-corrupt', `Block ${current} lists more entries than it contains; the file is corrupt.`)
      for (let i = 0; i < count && total <= limitBytes; i++) await visit(this.int(data, 8 + i * this.idSize), depth + 1)
    }
    await visit(bid, 0)
    return blocks
  }

  async readNodeData(bid: number, limitBytes = Infinity): Promise<Uint8Array> {
    const blocks = await this.readNodeBlocks(bid, limitBytes)
    if (blocks.length === 1) return blocks[0]
    const out = new Uint8Array(blocks.reduce((sum, block) => sum + block.length, 0))
    let offset = 0
    for (const block of blocks) {
      out.set(block, offset)
      offset += block.length
    }
    return out
  }

  /** Reads the subnode tree (SLBLOCK/SIBLOCK) of a node ([MS-PST] 2.2.2.8.3.3). */
  async readSubnodes(bidSub: number): Promise<Map<number, SubnodeEntry>> {
    const map = new Map<number, SubnodeEntry>()
    if (bidSub === 0) return map
    const s = this.idSize
    const visit = async (bid: number, depth: number) => {
      if (depth > 4) throw new ParseError('pst.subnode-depth', 'A subnode tree is too deep; the file is corrupt.')
      const data = await this.readBlock(bid)
      if (data[0] !== 0x02) throw new ParseError('pst.subnode-corrupt', `Block ${bid} is not a valid subnode block; the file is corrupt.`)
      const level = data[1]
      const count = u16(data, 2)
      const start = this.unicode ? 8 : 4
      const entrySize = level === 0 ? 3 * s : 2 * s
      if (start + count * entrySize > data.length) throw new ParseError('pst.subnode-corrupt', `Subnode block ${bid} lists more entries than it contains; the file is corrupt.`)
      for (let i = 0; i < count; i++) {
        const offset = start + i * entrySize
        const nid = u32(data, offset)
        if (level === 0) map.set(nid, { nid, bidData: this.int(data, offset + s), bidSub: this.int(data, offset + 2 * s) })
        else await visit(this.int(data, offset + s), depth + 1)
      }
    }
    await visit(bidSub, 0)
    return map
  }
}
