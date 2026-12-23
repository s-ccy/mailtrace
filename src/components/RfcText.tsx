import { Fragment } from 'react'

export type RfcPart = { text: string; number?: string }

/** Split application-authored text without turning URLs or email addresses into links. */
export function splitRfcReferences(text: string): RfcPart[] {
  const parts: RfcPart[] = []
  let end = 0
  for (const match of text.matchAll(/\bRFC[ \t\u00a0-]*[1-9]\d{0,4}(?:[/–-][1-9]\d{0,4})*(?!\d)/gi)) {
    const index = match.index
    const startOfToken = text.slice(0, index).search(/\S+$/)
    const remaining = text.slice(index).search(/\s/)
    const token = text.slice(startOfToken < 0 ? index : startOfToken, remaining < 0 ? text.length : index + remaining)
    if (token.includes('://') || token.includes('@') || /^www\./i.test(token)) continue
    if (index > end) parts.push({ text: text.slice(end, index) })
    const references = [...match[0].matchAll(/[1-9]\d{0,4}/g)]
    let offset = 0
    references.forEach((reference, position) => {
      const numberStart = reference.index
      if (position === 0) {
        parts.push({ text: match[0].slice(0, numberStart + reference[0].length), number: reference[0] })
      } else {
        parts.push({ text: match[0].slice(offset, numberStart) })
        parts.push({ text: reference[0], number: reference[0] })
      }
      offset = numberStart + reference[0].length
    })
    end = index + match[0].length
  }
  if (end < text.length) parts.push({ text: text.slice(end) })
  return parts
}

export function RfcLink({ number, children }: { number: string; children: string }) {
  return (
    <a href={`https://www.rfc-editor.org/rfc/rfc${number}.html`} target="_blank" rel="noopener noreferrer" aria-label={`RFC ${number} (opens in a new tab)`}>
      {children}
    </a>
  )
}

export function RfcText({ text }: { text: string }) {
  return (
    <>
      {splitRfcReferences(text).map((part, index) =>
        part.number ? <RfcLink key={index} number={part.number}>{part.text}</RfcLink> : <Fragment key={index}>{part.text}</Fragment>,
      )}
    </>
  )
}
