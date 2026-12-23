import { decodeUtf16le, u16, u32 } from './binary'
import { CFB_MAGIC } from './detect'
import { ParseError } from './types'

const ENDOFCHAIN = 0xfffffffe
const FREESECT = 0xffffffff
const NOSTREAM = 0xffffffff
const MAX_REG_SECT = 0xfffffffa

export interface CfbEntry {
  /** Directory entry index (stream ID). */
  id: number
  name: string
  /** 1 storage, 2 stream, 5 root storage. */
  type: number
  clsid: string
  start: number
  size: number
  children: CfbEntry[]
  parent?: CfbEntry
}

interface RawEntry extends CfbEntry {
  left: number
  right: number
  child: number
}

/**
 * Minimal read-only reader for the Compound File Binary format ([MS-CFB]) used by Outlook .msg files.
 * Every sector chain is bounds-checked and loop-protected so corrupt files raise a ParseError.
 */
export class CfbReader {
  readonly bytes: Uint8Array
  readonly majorVersion: number
  readonly sectorSize: number
  readonly miniSectorSize: number
  readonly miniCutoff: number
  readonly root: CfbEntry
  readonly entries: CfbEntry[]
  private readonly fat: Uint32Array
  private miniFat?: Uint32Array
  private miniStream?: Uint8Array

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    if (bytes.length < 512 || !CFB_MAGIC.every((value, index) => bytes[index] === value)) {
      throw new ParseError('cfb.signature', 'The file is not an OLE compound file (signature D0 CF 11 E0 A1 B1 1A E1 missing) or is truncated.')
    }
    if (u16(bytes, 0x1c) !== 0xfffe) throw new ParseError('cfb.byte-order', 'Unsupported compound-file byte order marker.')
    this.majorVersion = u16(bytes, 0x1a)
    const shift = u16(bytes, 0x1e)
    const miniShift = u16(bytes, 0x20)
    if (!((this.majorVersion === 3 && shift === 9) || (this.majorVersion === 4 && shift === 12))) {
      throw new ParseError('cfb.version', `Unsupported compound-file version ${this.majorVersion} with sector shift ${shift}.`)
    }
    if (miniShift !== 6) throw new ParseError('cfb.mini-sector', `Unsupported mini sector shift ${miniShift}.`)
    this.sectorSize = 1 << shift
    this.miniSectorSize = 1 << miniShift
    this.miniCutoff = u32(bytes, 0x38) || 4096
    this.fat = this.readFat()
    this.entries = this.readDirectory()
    const root = this.entries[0]
    if (!root || root.type !== 5) throw new ParseError('cfb.root', 'The compound-file root directory entry is missing or invalid.')
    this.root = root
    this.linkTree()
  }

  private sector(sector: number): Uint8Array {
    const offset = (sector + 1) * this.sectorSize
    if (sector > MAX_REG_SECT || offset >= this.bytes.length) {
      throw new ParseError('cfb.truncated', `Sector ${sector} lies beyond the end of the file; the file is truncated or corrupt.`)
    }
    return this.bytes.subarray(offset, Math.min(this.bytes.length, offset + this.sectorSize))
  }

  private readFat(): Uint32Array {
    const fatCount = u32(this.bytes, 0x2c)
    const perSector = this.sectorSize / 4
    if (fatCount === 0 || fatCount > Math.ceil(this.bytes.length / this.sectorSize)) {
      throw new ParseError('cfb.fat', 'The compound-file FAT sector count is invalid; the file is truncated or corrupt.')
    }
    const fatSectors: number[] = []
    for (let i = 0; i < 109 && fatSectors.length < fatCount; i++) fatSectors.push(u32(this.bytes, 0x4c + i * 4))
    let difat = u32(this.bytes, 0x44)
    const seen = new Set<number>()
    while (fatSectors.length < fatCount && difat !== ENDOFCHAIN && difat !== FREESECT) {
      if (seen.has(difat)) throw new ParseError('cfb.loop', 'The compound-file DIFAT chain loops; the file is corrupt.')
      seen.add(difat)
      const data = this.sector(difat)
      for (let i = 0; i < perSector - 1 && fatSectors.length < fatCount; i++) fatSectors.push(u32(data, i * 4))
      difat = u32(data, (perSector - 1) * 4)
    }
    if (fatSectors.length < fatCount) throw new ParseError('cfb.fat', 'The compound-file FAT is incomplete; the file is truncated or corrupt.')
    const fat = new Uint32Array(fatCount * perSector).fill(FREESECT)
    fatSectors.forEach((sector, index) => {
      const data = this.sector(sector)
      for (let i = 0; i < perSector && i * 4 + 3 < data.length; i++) fat[index * perSector + i] = u32(data, i * 4)
    })
    return fat
  }

  private chain(start: number, table: Uint32Array, label: string): number[] {
    const sectors: number[] = []
    let current = start
    const seen = new Set<number>()
    while (current !== ENDOFCHAIN) {
      if (current === FREESECT && sectors.length === 0) return sectors
      if (current > MAX_REG_SECT || current >= table.length) throw new ParseError('cfb.chain', `The ${label} sector chain points outside the allocation table; the file is corrupt.`)
      if (seen.has(current)) throw new ParseError('cfb.loop', `The ${label} sector chain loops; the file is corrupt.`)
      seen.add(current)
      sectors.push(current)
      current = table[current]
    }
    return sectors
  }

  private readChain(start: number, size: number | undefined, label: string): Uint8Array {
    const sectors = this.chain(start, this.fat, label)
    const total = size ?? sectors.length * this.sectorSize
    if (sectors.length * this.sectorSize < total) {
      throw new ParseError('cfb.short-stream', `The ${label} is shorter than its declared size; the file is truncated or corrupt.`)
    }
    const out = new Uint8Array(total)
    let written = 0
    for (const sector of sectors) {
      if (written >= total) break
      const data = this.sector(sector)
      const take = Math.min(data.length, total - written)
      out.set(data.subarray(0, take), written)
      written += take
    }
    if (written < total) throw new ParseError('cfb.truncated', `The ${label} ends early; the file is truncated.`)
    return out
  }

  private readDirectory(): RawEntry[] {
    const data = this.readChain(u32(this.bytes, 0x30), undefined, 'directory')
    const entries: RawEntry[] = []
    for (let offset = 0; offset + 128 <= data.length; offset += 128) {
      const type = data[offset + 0x42]
      const nameLength = Math.min(64, u16(data, offset + 0x40))
      entries.push({
        id: entries.length,
        name: type === 0 ? '' : decodeUtf16le(data.subarray(offset, offset + nameLength)),
        type,
        clsid: Array.from(data.subarray(offset + 0x50, offset + 0x60), b => b.toString(16).padStart(2, '0')).join(''),
        start: u32(data, offset + 0x74),
        size: this.majorVersion === 3 ? u32(data, offset + 0x78) : u32(data, offset + 0x78) + u32(data, offset + 0x7c) * 0x100000000,
        children: [],
        left: u32(data, offset + 0x44),
        right: u32(data, offset + 0x48),
        child: u32(data, offset + 0x4c),
      })
    }
    return entries
  }

  private linkTree(): void {
    const entries = this.entries as RawEntry[]
    const visited = new Set<number>([0])
    const collect = (parent: CfbEntry, first: number) => {
      const stack = [first]
      while (stack.length > 0) {
        const current = stack.pop() as number
        if (current === NOSTREAM) continue
        const entry = entries[current]
        if (!entry || entry.type === 0) throw new ParseError('cfb.directory', 'A compound-file directory link points to a missing entry; the file is corrupt.')
        if (visited.has(current)) throw new ParseError('cfb.loop', 'The compound-file directory tree contains a loop; the file is corrupt.')
        visited.add(current)
        entry.parent = parent
        parent.children.push(entry)
        stack.push(entry.left, entry.right)
        if (entry.type === 1) collect(entry, entry.child)
      }
    }
    collect(this.root, (this.root as RawEntry).child)
  }

  private getMiniStream(): { stream: Uint8Array; fat: Uint32Array } {
    if (!this.miniStream || !this.miniFat) {
      this.miniStream = this.root.start === ENDOFCHAIN || this.root.size === 0 ? new Uint8Array(0) : this.readChain(this.root.start, this.root.size, 'mini stream')
      const count = u32(this.bytes, 0x40)
      const start = u32(this.bytes, 0x3c)
      const raw = count === 0 || start === ENDOFCHAIN ? new Uint8Array(0) : this.readChain(start, undefined, 'mini FAT')
      const fat = new Uint32Array(Math.floor(raw.length / 4))
      for (let i = 0; i < fat.length; i++) fat[i] = u32(raw, i * 4)
      this.miniFat = fat
    }
    return { stream: this.miniStream, fat: this.miniFat }
  }

  /** Reads the full contents of a stream entry. */
  read(entry: CfbEntry): Uint8Array {
    if (entry.type !== 2) throw new ParseError('cfb.not-stream', `"${entry.name}" is not a stream.`)
    if (entry.size === 0) return new Uint8Array(0)
    if (entry.size > this.bytes.length) throw new ParseError('cfb.short-stream', `Stream "${entry.name}" declares a size larger than the file; the file is corrupt.`)
    if (entry.size >= this.miniCutoff) return this.readChain(entry.start, entry.size, `stream "${entry.name}"`)
    const { stream, fat } = this.getMiniStream()
    const sectors = this.chain(entry.start, fat, `mini stream "${entry.name}"`)
    const out = new Uint8Array(entry.size)
    let written = 0
    for (const sector of sectors) {
      if (written >= entry.size) break
      const offset = sector * this.miniSectorSize
      const take = Math.min(this.miniSectorSize, entry.size - written)
      if (offset + take > stream.length) throw new ParseError('cfb.truncated', `Stream "${entry.name}" points beyond the mini stream; the file is corrupt.`)
      out.set(stream.subarray(offset, offset + take), written)
      written += take
    }
    if (written < entry.size) throw new ParseError('cfb.truncated', `Stream "${entry.name}" is shorter than declared; the file is truncated.`)
    return out
  }

  child(storage: CfbEntry, name: string): CfbEntry | undefined {
    const upper = name.toUpperCase()
    return storage.children.find(entry => entry.name.toUpperCase() === upper)
  }
}
