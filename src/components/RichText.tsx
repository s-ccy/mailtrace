import { Fragment, type ReactNode } from 'react'
import { ExternalLink as ExternalLinkIcon } from 'lucide-react'
import { RfcText } from './RfcText'

export type RichToken =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'strong'; children: RichToken[] }
  | { type: 'em'; children: RichToken[] }
  | { type: 'link'; href: string; children: RichToken[] }

const MAX_DEPTH = 4
const ESCAPABLE = '`*[]()\\'

/** Only absolute https URLs without embedded credentials are rendered as links. */
export function isSafeHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && !url.username && !url.password && Boolean(url.hostname)
  } catch {
    return false
  }
}

function findClosingStar(text: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    if (text[i] === '\\') {
      i++
      continue
    }
    if (text[i] === '*' && text[i + 1] !== '*' && text[i - 1] !== '*' && text[i - 1] !== ' ') return i
  }
  return -1
}

/**
 * Tokenises the small inline markup subset used by content files:
 * `code`, **bold**, *emphasis* and [text](https://url). Everything else is plain text,
 * so HTML in content is displayed literally and can never be interpreted.
 */
export function tokenizeRichText(text: string, depth = 0): RichToken[] {
  const tokens: RichToken[] = []
  let buffer = ''
  const flush = () => {
    if (buffer) tokens.push({ type: 'text', value: buffer })
    buffer = ''
  }
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\\' && i + 1 < text.length && ESCAPABLE.includes(text[i + 1])) {
      buffer += text[i + 1]
      i += 2
      continue
    }
    if (ch === '`') {
      const end = text.indexOf('`', i + 1)
      if (end > i + 1) {
        flush()
        tokens.push({ type: 'code', value: text.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }
    if (depth < MAX_DEPTH && ch === '*' && text[i + 1] === '*') {
      const end = text.indexOf('**', i + 2)
      if (end > i + 2) {
        flush()
        tokens.push({ type: 'strong', children: tokenizeRichText(text.slice(i + 2, end), depth + 1) })
        i = end + 2
        continue
      }
    }
    if (depth < MAX_DEPTH && ch === '*' && text[i + 1] !== '*' && text[i + 1] !== ' ' && text[i + 1] !== undefined) {
      const end = findClosingStar(text, i + 1)
      if (end > i + 1) {
        flush()
        tokens.push({ type: 'em', children: tokenizeRichText(text.slice(i + 1, end), depth + 1) })
        i = end + 1
        continue
      }
    }
    if (depth < MAX_DEPTH && ch === '[') {
      const close = text.indexOf('](', i + 1)
      const end = close > i ? text.indexOf(')', close + 2) : -1
      if (close > i && end > close + 2 && !text.slice(i + 1, close).includes('[')) {
        const label = text.slice(i + 1, close)
        const href = text.slice(close + 2, end).trim()
        flush()
        const children = tokenizeRichText(label, depth + 1)
        if (isSafeHttpsUrl(href)) tokens.push({ type: 'link', href, children })
        else tokens.push(...children)
        i = end + 1
        continue
      }
    }
    buffer += ch
    i++
  }
  flush()
  return tokens
}

function renderTokens(tokens: RichToken[], keyPrefix = 'r', insideLink = false): ReactNode[] {
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`
    switch (token.type) {
      case 'text':
        return <Fragment key={key}>{insideLink ? token.value : <RfcText text={token.value} />}</Fragment>
      case 'code':
        return <code key={key}>{insideLink ? token.value : <RfcText text={token.value} />}</code>
      case 'strong':
        return <strong key={key}>{renderTokens(token.children, key, insideLink)}</strong>
      case 'em':
        return <em key={key}>{renderTokens(token.children, key, insideLink)}</em>
      case 'link':
        return (
          <a key={key} href={token.href} target="_blank" rel="noopener noreferrer">
            {renderTokens(token.children, key, true)}
            <ExternalLinkIcon size={12} aria-hidden="true" style={{ marginLeft: 3, verticalAlign: 'baseline' }} />
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        )
    }
  })
}

interface RichTextProps {
  text: string
  as?: 'span' | 'p' | 'div' | 'li'
  className?: string
}

export function RichText({ text, as: Tag = 'span', className }: RichTextProps) {
  return <Tag className={className}>{renderTokens(tokenizeRichText(text))}</Tag>
}
