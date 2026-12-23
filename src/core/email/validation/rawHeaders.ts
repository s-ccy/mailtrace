import type { ParseWarning } from '../models/email'
import type { ResourceLimits } from '../parsers/types'

const FIELD_LINE = /^[!-9;-~]+[ \t]*:/

export interface HeaderInputValidation {
  /** False when the input cannot be analysed at all. */
  valid: boolean
  /** Blocking problems, written for end users. */
  problems: string[]
  /** Non-blocking issues; analysis can proceed but may be incomplete. */
  warnings: ParseWarning[]
  /** Whether the text appears to contain a body after the header block. */
  hasBody: boolean
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

function isBinaryLike(text: string): boolean {
  const sample = text.slice(0, 8192)
  if (sample.includes('\u0000')) return true
  let control = 0
  let replacement = 0
  for (const char of sample) {
    const code = char.charCodeAt(0)
    if (code < 0x09 || (code > 0x0d && code < 0x20)) control++
    if (char === '\uFFFD') replacement++
  }
  return sample.length > 0 && (control + replacement) / sample.length > 0.05
}

function isHtml(lines: string[], text: string): boolean {
  const start = text.trimStart().slice(0, 200).toLowerCase()
  if (start.startsWith('<!doctype html') || start.startsWith('<html') || start.startsWith('<div') || start.startsWith('<table') || start.startsWith('<body')) return true
  const tagLines = lines.slice(0, 50).filter(line => /^\s*<\/?[a-z][a-z0-9]*[\s>/]/i.test(line)).length
  return tagLines >= 3 && tagLines >= Math.min(lines.length, 50) / 2
}

/**
 * Validates pasted raw headers (or a pasted full message) before parsing and explains
 * problems in plain language.
 */
export function validateHeaderText(text: string, limits: ResourceLimits): HeaderInputValidation {
  const problems: string[] = []
  const warnings: ParseWarning[] = []
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (trimmed === '') {
    return { valid: false, problems: ['Nothing to analyse: paste the raw email headers (or the complete message source) into the text box.'], warnings, hasBody: false }
  }
  const bytes = byteLength(text)
  if (bytes > limits.maxMessageBytes) {
    problems.push(`The pasted text is ${(bytes / 1024 / 1024).toFixed(1)} MiB, which exceeds the ${Math.floor(limits.maxMessageBytes / 1024 / 1024)} MiB limit for a single message. Save it as an .eml file and import it, or paste only the header section.`)
    return { valid: false, problems, warnings, hasBody: false }
  }
  if (isBinaryLike(text)) {
    problems.push('The pasted text contains binary data. Outlook .msg, .pst and .ost files cannot be pasted; import them with the file picker instead.')
    return { valid: false, problems, warnings, hasBody: false }
  }

  const body = text.replace(/^\uFEFF/, '').replace(/^(?:[ \t]*(?:\r\n|\n|\r))+/, '')
  const lines = body.split(/\r\n|\n|\r/)
  const blank = lines.findIndex(line => line === '')
  const headerLines = blank === -1 ? lines : lines.slice(0, blank)
  const dedent = (line: string) => line.replace(/^[ \t]+(?=[!-9;-~]+[ \t]*:)/, '')
  const fieldCount = headerLines.filter(line => FIELD_LINE.test(line) || FIELD_LINE.test(dedent(line))).length

  if (isHtml(lines, body) && fieldCount === 0) {
    problems.push('This looks like HTML (for example a rendered email or web page), not raw headers. Use your mail client\'s "Show original", "View source" or "Internet headers" option and paste that text instead.')
    return { valid: false, problems, warnings, hasBody: false }
  }
  if (fieldCount === 0) {
    problems.push('No email header fields were found. Header lines look like "Name: value" (for example "Received: from …" or "From: …"). Copy the headers from your mail client\'s "Show original" or "Message source" view.')
    return { valid: false, problems, warnings, hasBody: false }
  }

  const headerBytes = headerLines.reduce((sum, line) => sum + line.length + 2, 0)
  if (headerBytes > limits.maxHeaderBytes) {
    problems.push(`The header block is ${Math.ceil(headerBytes / 1024)} KiB, which exceeds the ${Math.floor(limits.maxHeaderBytes / 1024)} KiB header limit.`)
    return { valid: false, problems, warnings, hasBody: false }
  }

  // Lines that are neither header fields nor continuations suggest body text without a separating blank line.
  const firstInvalid = headerLines.findIndex((line, index) => index > 0 && line !== '' && !/^[ \t]/.test(line) && !FIELD_LINE.test(line))
  if (firstInvalid > 0) {
    const trailing = headerLines.slice(firstInvalid)
    const invalidRatio = trailing.filter(line => !FIELD_LINE.test(line) && !/^[ \t]/.test(line)).length / trailing.length
    if (blank === -1 && invalidRatio > 0.5) {
      warnings.push({
        code: 'input.missing-blank-line',
        severity: 'warning',
        message: `Line ${firstInvalid + 1} and the lines after it are not header fields. The headers may be missing the blank line that separates them from the message body; those lines were ignored.`,
      })
    }
  }

  const lastHeader = [...headerLines].reverse().find(line => line.trim() !== '') ?? ''
  const truncationHints: string[] = []
  if (/[;,=]\s*$/.test(lastHeader) || /=\?[^?\s]*\?[bq]?\??[^?\s]*$/i.test(lastHeader)) truncationHints.push('the last line ends mid-value')
  if (/^[!-9;-~]+[ \t]*:\s*$/.test(lastHeader)) truncationHints.push('the last field has no value')
  const keys = headerLines.filter(line => FIELD_LINE.test(line)).map(line => line.slice(0, line.indexOf(':')).trim().toLowerCase())
  const lastReceived = headerLines.map((line, index) => ({ line, index })).filter(entry => /^received[ \t]*:/i.test(entry.line)).pop()
  if (lastReceived) {
    let received = lastReceived.line
    for (let i = lastReceived.index + 1; i < headerLines.length && /^[ \t]/.test(headerLines[i]); i++) received += headerLines[i]
    if (!received.includes(';') && lastReceived.index === headerLines.length - 1) truncationHints.push('the final Received field has no date')
  }
  if (truncationHints.length > 0) {
    warnings.push({ code: 'input.possibly-truncated', severity: 'warning', message: `The headers may be truncated (${truncationHints.join('; ')}). Copy the complete header block if possible.` })
  }
  const missing = ['from', 'date'].filter(key => !keys.includes(key))
  if (missing.length > 0) {
    warnings.push({
      code: 'input.partial-headers',
      severity: 'info',
      message: `The pasted headers do not include ${missing.map(key => key === 'from' ? 'From' : 'Date').join(' or ')}. Analysis will run on what is present and list the checks that cannot be performed.`,
    })
  }

  const hasBody = blank !== -1 && lines.slice(blank + 1).some(line => line.trim() !== '')
  return { valid: true, problems, warnings, hasBody }
}
