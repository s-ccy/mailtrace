/**
 * Test-only writer for minimal Compound File Binary (MS-CFB v3) files and Outlook .msg files
 * (MS-OXMSG). Produces real byte layouts so the native readers are exercised end to end.
 */

export interface CfbStream {
  name: string
  data: Uint8Array
}

export interface CfbStorage {
  name: string
  children: CfbNode[]
  clsid?: Uint8Array
}

export type CfbNode = CfbStream | CfbStorage

const SECTOR = 512
const MINI = 64
const CUTOFF = 4096
const ENDOFCHAIN = 0xfffffffe
const FREESECT = 0xffffffff
const FATSECT = 0xfffffffd
const NOSTREAM = 0xffffffff

function isStorage(node: CfbNode): node is CfbStorage {
  return 'children' in node
}

function compareNames(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length
  const ua = a.toUpperCase()
  const ub = b.toUpperCase()
  return ua < ub ? -1 : ua > ub ? 1 : 0
}

interface FlatEntry {
  name: string
  data?: Uint8Array
  clsid?: Uint8Array
  type: number
  left: number
  right: number
  child: number
  start: number
  size: number
}

export function buildCfb(root: { children: CfbNode[]; clsid?: Uint8Array }): Uint8Array {
  const entries: FlatEntry[] = [{ name: 'Root Entry', clsid: root.clsid, type: 5, left: NOSTREAM, right: NOSTREAM, child: NOSTREAM, start: ENDOFCHAIN, size: 0 }]
  const assign = (parentIndex: number, children: CfbNode[]) => {
    const sorted = [...children].sort((a, b) => compareNames(a.name, b.name))
    const ids = sorted.map(child => {
      entries.push({
        name: child.name,
        data: isStorage(child) ? undefined : child.data,
        clsid: isStorage(child) ? child.clsid : undefined,
        type: isStorage(child) ? 1 : 2,
        left: NOSTREAM, right: NOSTREAM, child: NOSTREAM, start: ENDOFCHAIN, size: 0,
      })
      return entries.length - 1
    })
    // Right-leaning chain: a valid (if unbalanced) binary search tree.
    ids.forEach((id, index) => { entries[id].right = ids[index + 1] ?? NOSTREAM })
    entries[parentIndex].child = ids[0] ?? NOSTREAM
    sorted.forEach((child, index) => { if (isStorage(child)) assign(ids[index], child.children) })
  }
  assign(0, root.children)

  const miniChunks: Uint8Array[] = []
  const miniFat: number[] = []
  const bigStreams: FlatEntry[] = []
  for (const entry of entries) {
    if (entry.type !== 2 || !entry.data) continue
    const data = entry.data
    entry.size = data.length
    if (data.length === 0) continue
    if (data.length < CUTOFF) {
      const first = miniFat.length
      const count = Math.ceil(data.length / MINI)
      for (let i = 0; i < count; i++) {
        miniFat.push(i === count - 1 ? ENDOFCHAIN : first + i + 1)
        const chunk = new Uint8Array(MINI)
        chunk.set(data.subarray(i * MINI, (i + 1) * MINI))
        miniChunks.push(chunk)
      }
      entry.start = first
    } else {
      bigStreams.push(entry)
    }
  }
  const miniStream = new Uint8Array(miniChunks.length * MINI)
  miniChunks.forEach((chunk, index) => miniStream.set(chunk, index * MINI))

  const dirSectors = Math.ceil((entries.length * 128) / SECTOR)
  const miniFatSectors = Math.ceil((miniFat.length * 4) / SECTOR)
  const miniStreamSectors = Math.ceil(miniStream.length / SECTOR)
  const bigSectors = bigStreams.reduce((sum, entry) => sum + Math.ceil(entry.size / SECTOR), 0)
  const dataSectors = dirSectors + miniFatSectors + miniStreamSectors + bigSectors
  let fatSectors = 1
  while (fatSectors * 128 < fatSectors + dataSectors) fatSectors++
  if (fatSectors > 109) throw new Error('Test CFB builder supports at most 109 FAT sectors')
  const total = fatSectors + dataSectors
  const fat = new Array<number>(fatSectors * 128).fill(FREESECT)
  for (let i = 0; i < fatSectors; i++) fat[i] = FATSECT
  let next = fatSectors
  const chain = (count: number): number => {
    if (count === 0) return ENDOFCHAIN
    const start = next
    for (let i = 0; i < count; i++) fat[start + i] = i === count - 1 ? ENDOFCHAIN : start + i + 1
    next += count
    return start
  }
  const dirStart = chain(dirSectors)
  const miniFatStart = chain(miniFatSectors)
  const miniStreamStart = chain(miniStreamSectors)
  entries[0].start = miniStream.length > 0 ? miniStreamStart : ENDOFCHAIN
  entries[0].size = miniStream.length
  for (const entry of bigStreams) entry.start = chain(Math.ceil(entry.size / SECTOR))

  const out = new Uint8Array(SECTOR * (total + 1))
  const view = new DataView(out.buffer)
  ;[0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].forEach((b, i) => { out[i] = b })
  view.setUint16(0x18, 0x003e, true)
  view.setUint16(0x1a, 3, true)
  view.setUint16(0x1c, 0xfffe, true)
  view.setUint16(0x1e, 9, true)
  view.setUint16(0x20, 6, true)
  view.setUint32(0x2c, fatSectors, true)
  view.setUint32(0x30, dirStart, true)
  view.setUint32(0x38, CUTOFF, true)
  view.setUint32(0x3c, miniFatSectors > 0 ? miniFatStart : ENDOFCHAIN, true)
  view.setUint32(0x40, miniFatSectors, true)
  view.setUint32(0x44, ENDOFCHAIN, true)
  for (let i = 0; i < 109; i++) view.setUint32(0x4c + i * 4, i < fatSectors ? i : FREESECT, true)

  const sectorOffset = (sector: number) => (sector + 1) * SECTOR
  fat.forEach((value, index) => view.setUint32(sectorOffset(0) + index * 4, value, true))
  for (let i = 0; i < dirSectors * 4; i++) {
    const base = sectorOffset(dirStart) + i * 128
    view.setUint32(base + 0x44, NOSTREAM, true)
    view.setUint32(base + 0x48, NOSTREAM, true)
    view.setUint32(base + 0x4c, NOSTREAM, true)
    const entry = entries[i]
    if (!entry) continue
    for (let c = 0; c < entry.name.length; c++) view.setUint16(base + c * 2, entry.name.charCodeAt(c), true)
    view.setUint16(base + 0x40, (entry.name.length + 1) * 2, true)
    out[base + 0x42] = entry.type
    out[base + 0x43] = 1
    view.setUint32(base + 0x44, entry.left, true)
    view.setUint32(base + 0x48, entry.right, true)
    view.setUint32(base + 0x4c, entry.child, true)
    if (entry.clsid) out.set(entry.clsid, base + 0x50)
    view.setUint32(base + 0x74, entry.start, true)
    view.setUint32(base + 0x78, entry.size, true)
  }
  miniFat.forEach((value, index) => view.setUint32(sectorOffset(miniFatStart) + index * 4, value, true))
  for (let i = miniFat.length; i < miniFatSectors * 128; i++) view.setUint32(sectorOffset(miniFatStart) + i * 4, FREESECT, true)
  if (miniStream.length > 0) out.set(miniStream, sectorOffset(miniStreamStart))
  for (const entry of bigStreams) if (entry.data) out.set(entry.data, sectorOffset(entry.start))
  return out
}

// ---- MSG (MS-OXMSG) ----

export type MsgPropValue =
  | { type: 0x001f; value: string }
  | { type: 0x001e; value: string }
  | { type: 0x0102; value: Uint8Array }
  | { type: 0x0003; value: number }
  | { type: 0x000b; value: boolean }
  | { type: 0x0040; value: Date }

export type MsgProps = Record<number, MsgPropValue>

export interface MsgSpec {
  props: MsgProps
  recipients?: MsgProps[]
  attachments?: MsgProps[]
}

export function utf16le(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 2)
  for (let i = 0; i < text.length; i++) {
    out[i * 2] = text.charCodeAt(i) & 0xff
    out[i * 2 + 1] = text.charCodeAt(i) >> 8
  }
  return out
}

export function dateToFiletime(date: Date): bigint {
  return (BigInt(date.getTime()) + 11644473600000n) * 10000n
}

function hex4(value: number): string {
  return value.toString(16).toUpperCase().padStart(4, '0')
}

function propertyStorage(props: MsgProps, headerSize: number): CfbNode[] {
  const nodes: CfbNode[] = []
  const entries: Uint8Array[] = []
  for (const [key, prop] of Object.entries(props)) {
    const id = Number(key)
    const entry = new Uint8Array(16)
    const view = new DataView(entry.buffer)
    view.setUint32(0, ((id << 16) | prop.type) >>> 0, true)
    view.setUint32(4, 0x06, true)
    if (prop.type === 0x0003) view.setUint32(8, prop.value, true)
    else if (prop.type === 0x000b) view.setUint32(8, prop.value ? 1 : 0, true)
    else if (prop.type === 0x0040) view.setBigUint64(8, dateToFiletime(prop.value), true)
    else {
      const data = prop.type === 0x001f ? utf16le(`${prop.value}\0`) : prop.type === 0x001e ? new TextEncoder().encode(`${prop.value}\0`) : prop.value
      view.setUint32(8, data.length, true)
      nodes.push({ name: `__substg1.0_${hex4(id)}${hex4(prop.type)}`, data })
    }
    entries.push(entry)
  }
  const properties = new Uint8Array(headerSize + entries.length * 16)
  entries.forEach((entry, index) => properties.set(entry, headerSize + index * 16))
  nodes.push({ name: '__properties_version1.0', data: properties })
  return nodes
}

/** CLSID {00020D0B-0000-0000-C000-000000000046} as stored in an MSG root entry. */
export const MSG_CLSID = new Uint8Array([0x0b, 0x0d, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46])

export function buildMsg(spec: MsgSpec): Uint8Array {
  const children: CfbNode[] = propertyStorage(spec.props, 32)
  ;(spec.recipients ?? []).forEach((recipient, index) => {
    children.push({ name: `__recip_version1.0_#${index.toString(16).toUpperCase().padStart(8, '0')}`, children: propertyStorage(recipient, 8) })
  })
  ;(spec.attachments ?? []).forEach((attachment, index) => {
    children.push({ name: `__attach_version1.0_#${index.toString(16).toUpperCase().padStart(8, '0')}`, children: propertyStorage(attachment, 8) })
  })
  children.push({ name: '__nameid_version1.0', children: [] })
  return buildCfb({ children, clsid: MSG_CLSID })
}
