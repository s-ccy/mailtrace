/**
 * DKIM canonicalisation (RFC 6376 section 3.4). Body inputs are binary strings
 * (one character per octet); bare LF line endings, common in stored messages,
 * are treated as CRLF.
 */

export type CanonicalisationAlgorithm = 'simple' | 'relaxed'

/** Canonicalises one header field given its raw text ("Name: value" with folding, no trailing CRLF). */
export function canonicaliseHeader(raw: string, algorithm: CanonicalisationAlgorithm): string {
  const text = raw.replace(/\r?\n$/, '')
  if (algorithm === 'simple') return `${text.replace(/\r?\n/g, '\r\n')}\r\n`
  const colon = text.indexOf(':')
  const name = (colon === -1 ? text : text.slice(0, colon)).replace(/[ \t]+$/, '').toLowerCase()
  const value = (colon === -1 ? '' : text.slice(colon + 1))
    .replace(/\r?\n/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
  return `${name}:${value}\r\n`
}

function normaliseLineEndings(body: string): string {
  return body.replace(/\r?\n/g, '\r\n')
}

/** Canonicalises a message body (RFC 6376 sections 3.4.3 and 3.4.4). */
export function canonicaliseBody(body: string, algorithm: CanonicalisationAlgorithm): string {
  let text = normaliseLineEndings(body)
  if (algorithm === 'relaxed') {
    text = text.split('\r\n').map(line => line.replace(/[ \t]+/g, ' ').replace(/ $/, '')).join('\r\n')
    text = text.replace(/(?:\r\n)+$/, '')
    return text === '' ? '' : `${text}\r\n`
  }
  text = text.replace(/(?:\r\n)+$/, '')
  return `${text}\r\n`
}

/** Removes the value of the b= tag from a DKIM-Signature field, keeping the tag name (RFC 6376 section 3.7). */
export function stripSignatureValue(raw: string): string {
  const colon = raw.indexOf(':')
  const name = raw.slice(0, colon + 1)
  const value = raw.slice(colon + 1)
  return name + value.replace(/(^|;)([ \t\r\n]*b[ \t\r\n]*=)[^;]*/, '$1$2')
}

/** Converts a binary (latin1) string to bytes. */
export function binaryToBytes(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff
  return bytes
}

/**
 * Encodes header text. Parsers decode header blocks as UTF-8 whenever the bytes
 * are valid UTF-8, so non-ASCII text is re-encoded as UTF-8 to recover the octets.
 */
export function headerTextToBytes(text: string): Uint8Array<ArrayBuffer> {
  if (/[^\x00-\x7f]/.test(text)) return new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>
  return binaryToBytes(text)
}
