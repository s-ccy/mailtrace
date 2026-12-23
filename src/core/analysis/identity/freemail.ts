/**
 * Locally maintained list of widely used public (free) mailbox providers.
 * Anyone can register an address at these domains, so a Reply-To pointing to
 * one of them while From shows an organisation's domain deserves attention.
 * The list is intentionally short and documented; it is not exhaustive.
 */
export const FREEMAIL_DOMAINS: readonly string[] = [
  'gmail.com', 'googlemail.com',
  'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
  'yahoo.com', 'ymail.com',
  'proton.me', 'protonmail.com', 'pm.me',
  'icloud.com', 'me.com', 'mac.com',
  'gmx.com', 'gmx.net', 'gmx.de',
  'aol.com',
  'mail.com',
  'zoho.com', 'zohomail.com',
  'yandex.com', 'yandex.ru',
  'tutanota.com', 'tuta.io',
  'fastmail.com',
  'web.de',
  // Fictional free-mail provider used only by MailTrace training samples.
  'freemail.example',
]

const SET = new Set(FREEMAIL_DOMAINS)

export function isFreemailDomain(domain: string | undefined): boolean {
  if (!domain) return false
  const d = domain.toLowerCase().replace(/\.$/, '')
  return SET.has(d)
}
