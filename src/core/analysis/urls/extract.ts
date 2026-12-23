import { parse } from 'parse5'
import type { EmailMessage } from '../../email/models/email'
import type { UrlOccurrence } from '../types'

export interface ExtractedUrl {
  /** URL exactly as found (after trimming surrounding whitespace/punctuation). */
  url: string
  occurrences: UrlOccurrence[]
}

export interface UrlExtraction {
  urls: ExtractedUrl[]
  totalOccurrences: number
  limitReached: boolean
  sourcesScanned: string[]
}

const TEXT_URL = /\b(?:(?:https?|ftp):\/\/|www\.)[^\s<>"'`{}|\\^]+/gi
const LINK_HEADERS = ['list-unsubscribe', 'list-post', 'list-help', 'list-subscribe', 'list-archive', 'list-owner']
const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' }

function trimTrailing(url: string): string {
  let result = url
  for (;;) {
    const last = result[result.length - 1]
    if (!last) break
    if ('.,;:!?\'"'.includes(last)) {
      result = result.slice(0, -1)
      continue
    }
    const open = PAIRS[last]
    if (open && result.split(open).length - 1 < result.split(last).length - 1) {
      result = result.slice(0, -1)
      continue
    }
    break
  }
  return result
}

/** Finds http(s)/ftp URLs and `www.` hostnames in plain text. */
export function extractUrlsFromText(text: string): string[] {
  const found: string[] = []
  for (const match of text.matchAll(TEXT_URL)) {
    const url = trimTrailing(match[0])
    if (url.length > 4) found.push(url)
  }
  return found
}

interface P5Node {
  nodeName: string
  value?: string
  attrs?: { name: string; value: string }[]
  childNodes?: P5Node[]
  content?: P5Node
}

const SKIP_TEXT = new Set(['script', 'style', 'noscript', 'template', 'head', 'title'])
const URL_ATTRIBUTES: Record<string, string> = { a: 'href', area: 'href', form: 'action', img: 'src', iframe: 'src', frame: 'src', embed: 'src', object: 'data', base: 'href' }

function textOf(node: P5Node): string {
  if (node.nodeName === '#text') return node.value ?? ''
  if (SKIP_TEXT.has(node.nodeName)) return ''
  return (node.childNodes ?? []).map(textOf).join('')
}

/** Absolute or scheme-bearing reference worth analysing; relative paths and fragments are ignored. */
function isAnalysable(value: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//') || /^www\./i.test(value)
}

/** Extracts link destinations (with anchor text) and URLs in visible text from HTML. Nothing is loaded. */
export function extractUrlsFromHtml(html: string): { url: string; occurrence: UrlOccurrence }[] {
  const results: { url: string; occurrence: UrlOccurrence }[] = []
  let document: P5Node
  try {
    document = parse(html) as unknown as P5Node
  } catch {
    return results
  }
  const textChunks: string[] = []
  const walk = (node: P5Node, depth: number) => {
    if (depth > 512) return
    if (node.nodeName === '#text') {
      textChunks.push(node.value ?? '')
      return
    }
    if (SKIP_TEXT.has(node.nodeName)) return
    const attribute = URL_ATTRIBUTES[node.nodeName]
    if (attribute) {
      // Browsers strip leading/trailing whitespace and remove tabs/newlines inside URLs.
      const value = node.attrs?.find(attr => attr.name === attribute)?.value?.trim().replace(/[\t\n\r]/g, '')
      if (value && isAnalysable(value)) {
        const occurrence: UrlOccurrence = { source: 'html-href', element: node.nodeName }
        if (node.nodeName === 'a' || node.nodeName === 'area') {
          const text = (node.nodeName === 'a' ? textOf(node) : node.attrs?.find(attr => attr.name === 'alt')?.value ?? '').replace(/\s+/g, ' ').trim()
          if (text) occurrence.anchorText = text.slice(0, 500)
        }
        results.push({ url: value, occurrence })
      }
    }
    for (const child of node.childNodes ?? []) walk(child, depth + 1)
    textChunks.push(' ')
  }
  walk(document, 0)
  for (const url of extractUrlsFromText(textChunks.join(''))) results.push({ url, occurrence: { source: 'html-text' } })
  return results
}

export function extractUrlsFromHeaders(message: Pick<EmailMessage, 'headers'>): { url: string; occurrence: UrlOccurrence }[] {
  const results: { url: string; occurrence: UrlOccurrence }[] = []
  for (const header of message.headers) {
    if (!LINK_HEADERS.includes(header.key)) continue
    for (const match of header.value.matchAll(/<([^<>]+)>/g)) {
      const url = match[1].trim().replace(/\s+/g, '')
      if (url) results.push({ url, occurrence: { source: 'header', headerName: header.name } })
    }
  }
  return results
}

/** Collects, deduplicates and caps URLs from the body (text and HTML) and link-related headers. */
export function extractUrls(message: Pick<EmailMessage, 'headers' | 'body'>, maxUrls: number): UrlExtraction {
  const sourcesScanned: string[] = []
  const found: { url: string; occurrence: UrlOccurrence }[] = []
  if (message.body.text) {
    sourcesScanned.push('plain-text body')
    for (const url of extractUrlsFromText(message.body.text)) found.push({ url, occurrence: { source: 'text-body' } })
  }
  if (message.body.html) {
    sourcesScanned.push('HTML body (parsed as data; nothing rendered or loaded)')
    found.push(...extractUrlsFromHtml(message.body.html))
  }
  sourcesScanned.push(`headers (${LINK_HEADERS.map(h => h.replace(/(^|-)([a-z])/g, (_m, d: string, c: string) => d + c.toUpperCase())).join(', ')})`)
  found.push(...extractUrlsFromHeaders(message))

  const map = new Map<string, ExtractedUrl>()
  let limitReached = false
  for (const item of found) {
    const existing = map.get(item.url)
    if (existing) {
      existing.occurrences.push(item.occurrence)
      continue
    }
    if (map.size >= maxUrls) {
      limitReached = true
      continue
    }
    map.set(item.url, { url: item.url, occurrences: [item.occurrence] })
  }
  return { urls: [...map.values()], totalOccurrences: found.length, limitReached, sourcesScanned }
}
