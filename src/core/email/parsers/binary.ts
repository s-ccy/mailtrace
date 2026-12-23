import { ParseError } from './types'

export function u8(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset >= bytes.length) throw outOfBounds(offset, 1, bytes.length)
  return bytes[offset]
}

export function u16(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 2 > bytes.length) throw outOfBounds(offset, 2, bytes.length)
  return bytes[offset] | (bytes[offset + 1] << 8)
}

export function u32(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 4 > bytes.length) throw outOfBounds(offset, 4, bytes.length)
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)) + bytes[offset + 3] * 0x1000000
}

/** Reads an unsigned 64-bit little-endian value; throws when it cannot be represented exactly. */
export function u64(bytes: Uint8Array, offset: number): number {
  const low = u32(bytes, offset)
  const high = u32(bytes, offset + 4)
  if (high >= 0x200000) throw new ParseError('binary.value-too-large', 'A 64-bit value in the file is too large to be a valid offset or identifier; the file is probably corrupt.')
  return high * 0x100000000 + low
}

export function i32(bytes: Uint8Array, offset: number): number {
  return u32(bytes, offset) | 0
}

function outOfBounds(offset: number, size: number, length: number): ParseError {
  return new ParseError('binary.out-of-bounds', `Attempted to read ${size} bytes at offset ${offset} of a ${length}-byte structure; the file is truncated or corrupt.`)
}

/** Converts bytes to a binary string (one char per byte), chunked to avoid call-stack limits. */
export function latin1(bytes: Uint8Array): string {
  let out = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return out
}

/** Decodes UTF-8, falling back to Latin-1 when the bytes are not valid UTF-8. */
export function decodeUtf8OrLatin1(bytes: Uint8Array): { text: string; encoding: 'utf-8' | 'latin1' } {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' }
  } catch {
    return { text: latin1(bytes), encoding: 'latin1' }
  }
}

export function decodeUtf16le(bytes: Uint8Array): string {
  let text = new TextDecoder('utf-16le').decode(bytes)
  const nul = text.indexOf('\u0000')
  if (nul !== -1) text = text.slice(0, nul)
  return text
}

const CODEPAGE_LABELS: Record<number, string> = {
  65001: 'utf-8', 20127: 'us-ascii', 28591: 'iso-8859-1', 28592: 'iso-8859-2', 28605: 'iso-8859-15',
  1200: 'utf-16le', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 20866: 'koi8-r', 50220: 'iso-2022-jp',
}

/** Decodes 8-bit MAPI strings using a Windows code page, defaulting to windows-1252. */
export function decodeCodepage(bytes: Uint8Array, codepage?: number): string {
  const labels: string[] = []
  if (codepage) labels.push(CODEPAGE_LABELS[codepage] ?? `windows-${codepage}`)
  labels.push('windows-1252')
  for (const label of labels) {
    try {
      let text = new TextDecoder(label).decode(bytes)
      const nul = text.indexOf('\u0000')
      if (nul !== -1) text = text.slice(0, nul)
      return text
    } catch {
      // Unsupported label; try the next one.
    }
  }
  return latin1(bytes)
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > bytes.length) return false
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false
  }
  return true
}

/** Windows FILETIME (100 ns ticks since 1601-01-01) to ISO string. */
export function filetimeToIso(bytes: Uint8Array, offset = 0): string | undefined {
  if (offset + 8 > bytes.length) return undefined
  const low = u32(bytes, offset)
  const high = u32(bytes, offset + 4)
  const ticks = high * 0x100000000 + low
  if (ticks === 0) return undefined
  const ms = ticks / 10_000 - 11_644_473_600_000
  if (!Number.isFinite(ms) || ms < -8.64e15 || ms > 8.64e15) return undefined
  return new Date(ms).toISOString()
}

export function hex(value: number, width = 4): string {
  return value.toString(16).toUpperCase().padStart(width, '0')
}
