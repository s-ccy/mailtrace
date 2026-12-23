export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, Math.max(0, max - 1))}…` : value
}

/** Human-readable duration such as "2 h 5 min" or "-30 s". */
export function formatDuration(seconds: number): string {
  const sign = seconds < 0 ? '-' : ''
  let rest = Math.abs(Math.round(seconds))
  if (rest < 60) return `${sign}${rest} s`
  const days = Math.floor(rest / 86400)
  rest -= days * 86400
  const hours = Math.floor(rest / 3600)
  rest -= hours * 3600
  const minutes = Math.floor(rest / 60)
  const secs = rest - minutes * 60
  const parts: string[] = []
  if (days) parts.push(`${days} d`)
  if (hours) parts.push(`${hours} h`)
  if (minutes) parts.push(`${minutes} min`)
  if (secs && !days) parts.push(`${secs} s`)
  return sign + parts.join(' ')
}

/** Redacts the local part of an address: `jane.doe@example.com` becomes `j***@example.com`. */
export function redactAddress(address: string): string {
  const at = address.lastIndexOf('@')
  if (at <= 0) return address
  return `${address[0]}***${address.slice(at)}`
}

const EMAIL_IN_TEXT = /([A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+)@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g

/** Redacts the local part of every email address found in free text. */
export function redactAddressesInText(text: string): string {
  return text.replace(EMAIL_IN_TEXT, (_match, local: string, domain: string) => `${local[0]}***@${domain}`)
}

const URL_IN_TEXT = /\b([a-z][a-z0-9+.-]*:\/\/[^\s?#<>"']*)([?#][^\s<>"']*)?/gi

/** Removes query strings and fragments from URLs found in free text. */
export function stripUrlQueries(text: string): string {
  return text.replace(URL_IN_TEXT, (_match, base: string, rest: string | undefined) => (rest ? `${base}?[query removed]` : base))
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`
}
