/**
 * Locally maintained list of well-known public URL-shortening services.
 * MailTrace never expands shortened links; the final destination remains
 * unknown unless investigated separately with an appropriate tool.
 */
export const URL_SHORTENERS: readonly string[] = [
  'bit.ly', 'bitly.com', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'rebrand.ly', 'cutt.ly',
  'shorturl.at', 'tiny.cc', 'rb.gy', 'v.gd', 't.ly', 'lnkd.in', 'trib.al', 's.id', 'bl.ink', 'short.io',
  // Fictional shortener used only in MailTrace training samples (reserved .example name).
  'short.example',
]

const SET = new Set(URL_SHORTENERS)

/** Returns the matching shortener domain for a hostname (exact or subdomain match). */
export function shortenerFor(hostname: string | undefined): string | undefined {
  if (!hostname) return undefined
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (SET.has(host)) return host
  return URL_SHORTENERS.find(domain => host.endsWith(`.${domain}`))
}
