import type { HeaderField, MimePartInfo } from '../models/email'
import { parseHeaderBlock } from '../normalisation/headers'

export interface ContentTypeInfo {
  type: string
  params: Record<string, string>
}

/** Parses `type/subtype; a=b; c="d"` including RFC 2231 `name*=charset''value` parameters. */
export function parseParameterised(value: string): ContentTypeInfo {
  const segments: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < value.length; i++) {
    const char = value[i]
    if (char === '\\' && quoted) {
      current += value[i + 1] ?? ''
      i++
      continue
    }
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (char === ';' && !quoted) {
      segments.push(current)
      current = ''
      continue
    }
    current += char
  }
  segments.push(current)
  const type = (segments.shift() ?? '').trim().toLowerCase()
  const params: Record<string, string> = {}
  const continuations: Record<string, { index: number; value: string; encoded: boolean }[]> = {}
  for (const segment of segments) {
    const eq = segment.indexOf('=')
    if (eq === -1) continue
    const rawName = segment.slice(0, eq).trim().toLowerCase()
    const paramValue = segment.slice(eq + 1).trim()
    const match = /^([^*]+)(?:\*(\d+))?(\*)?$/.exec(rawName)
    if (!match) continue
    const [, name, index, star] = match
    if (index === undefined && !star) {
      params[name] = paramValue
      continue
    }
    ;(continuations[name] ??= []).push({ index: Number(index ?? 0), value: paramValue, encoded: Boolean(star) })
  }
  for (const [name, parts] of Object.entries(continuations)) {
    parts.sort((a, b) => a.index - b.index)
    let charset = 'utf-8'
    const bytes: number[] = []
    parts.forEach((part, position) => {
      let text = part.value
      if (part.encoded && position === 0) {
        const quote = /^([^']*)'[^']*'(.*)$/.exec(text)
        if (quote) {
          charset = quote[1] || 'utf-8'
          text = quote[2]
        }
      }
      if (part.encoded) {
        for (let i = 0; i < text.length; i++) {
          if (text[i] === '%' && /^[0-9a-f]{2}$/i.test(text.slice(i + 1, i + 3))) {
            bytes.push(parseInt(text.slice(i + 1, i + 3), 16))
            i += 2
          } else {
            bytes.push(text.charCodeAt(i) & 0xff)
          }
        }
      } else {
        for (const char of text) bytes.push(char.charCodeAt(0) & 0xff)
      }
    })
    try {
      params[name] = new TextDecoder(charset).decode(new Uint8Array(bytes))
    } catch {
      params[name] = String.fromCharCode(...bytes)
    }
  }
  return { type, params }
}

export interface MimeScanLimits {
  maxParts: number
  maxDepth: number
}

/** Splits a multipart body (binary string) into its part strings. */
function splitMultipart(body: string, boundary: string): { parts: string[]; closed: boolean } {
  const delimiter = `--${boundary}`
  const starts: { lineStart: number; contentStart: number; close: boolean }[] = []
  let position = 0
  while (position <= body.length) {
    const index = position === 0 && body.startsWith(delimiter) ? 0 : body.indexOf(`\n${delimiter}`, position)
    if (index === -1) break
    const lineStart = index === 0 && body.startsWith(delimiter) && position === 0 ? 0 : index + 1
    const afterDelimiter = lineStart + delimiter.length
    const lineEnd = body.indexOf('\n', afterDelimiter)
    const rest = body.slice(afterDelimiter, lineEnd === -1 ? body.length : lineEnd)
    const close = rest.startsWith('--')
    if (close || /^[ \t]*\r?$/.test(rest)) {
      starts.push({ lineStart, contentStart: lineEnd === -1 ? body.length : lineEnd + 1, close })
      if (close) break
    }
    position = afterDelimiter
  }
  const parts: string[] = []
  for (let i = 0; i < starts.length - 1; i++) {
    if (starts[i].close) break
    let end = starts[i + 1].lineStart
    // The line break before a delimiter belongs to the delimiter (RFC 2046 section 5.1.1).
    if (body[end - 1] === '\n') end--
    if (body[end - 1] === '\r') end--
    parts.push(body.slice(starts[i].contentStart, Math.max(starts[i].contentStart, end)))
  }
  return { parts, closed: starts.some(start => start.close) }
}

/**
 * Walks the MIME tree of a message using the original header fields and raw body, recording
 * structural metadata only (no decoding of part content).
 */
export function scanMimeTree(headers: HeaderField[], rawBody: string, limits: MimeScanLimits): { parts: MimePartInfo[]; problems: string[] } {
  const parts: MimePartInfo[] = []
  const problems: string[] = []

  const visit = (fields: HeaderField[], body: string, path: string, depth: number) => {
    if (parts.length >= limits.maxParts) {
      if (!problems.some(problem => problem.startsWith('MIME part limit'))) problems.push(`MIME part limit of ${limits.maxParts} reached; remaining parts were not listed.`)
      return
    }
    const get = (key: string) => fields.find(field => field.key === key)?.value
    const contentType = parseParameterised(get('content-type') ?? 'text/plain')
    const disposition = get('content-disposition') ? parseParameterised(get('content-disposition') ?? '') : undefined
    const type = contentType.type || 'text/plain'
    parts.push({
      path,
      contentType: type,
      charset: contentType.params.charset,
      transferEncoding: get('content-transfer-encoding')?.toLowerCase(),
      disposition: disposition?.type,
      filename: disposition?.params.filename ?? contentType.params.name,
      size: body.length,
    })
    if (!type.startsWith('multipart/')) return
    const boundary = contentType.params.boundary
    if (!boundary) {
      problems.push(`Part ${path} is ${type} but has no boundary parameter.`)
      return
    }
    if (depth >= limits.maxDepth) {
      problems.push(`MIME nesting deeper than ${limits.maxDepth} levels was not scanned.`)
      return
    }
    const { parts: children, closed } = splitMultipart(body, boundary)
    if (children.length === 0) problems.push(`Part ${path} (${type}) contains no parts delimited by its boundary.`)
    if (!closed && children.length > 0) problems.push(`Part ${path} (${type}) has no closing boundary; the message may be truncated.`)
    children.forEach((child, index) => {
      const parsed = parseHeaderBlock(child.startsWith('\r\n') || child.startsWith('\n') ? `X-MailTrace-Empty: 1\r\n${child}` : child)
      const childFields = parsed.headers.filter(field => field.key !== 'x-mailtrace-empty')
      const childBody = parsed.remainder ?? ''
      visit(childFields, childBody, path === 'root' ? String(index + 1) : `${path}.${index + 1}`, depth + 1)
    })
  }

  visit(headers, rawBody, 'root', 0)
  return { parts, problems }
}
