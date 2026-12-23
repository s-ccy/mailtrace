import { parse } from 'tldts'
import { hasNonAscii, hostToAscii, hostToUnicode } from '../../utils/idn'
import { isSuspiciousMixedScript, scriptsIn } from '../../utils/unicode'
import { normaliseDomain } from './dmarc/alignment'
import { findConfusables, skeleton } from './urls/confusables'

/** Reserved top-level names (RFC 2606/6761) treated as domain suffixes in synthetic examples. */
const RESERVED_SUFFIXES = new Set(['example', 'test', 'invalid', 'localhost', 'local'])

export interface DomainParts {
  hostname: string
  registrableDomain?: string
  publicSuffix?: string
  /** Registrable domain without its public suffix, e.g. `northwind-bank`. */
  label?: string
  subdomain?: string
}

export function domainParts(host: string | undefined): DomainParts | undefined {
  const normalised = normaliseDomain(host)
  if (!normalised) return undefined
  const ascii = hostToAscii(normalised)
  const info = parse(ascii, { allowPrivateDomains: true })
  return {
    hostname: ascii,
    registrableDomain: info.domain ?? undefined,
    publicSuffix: info.publicSuffix ?? undefined,
    label: info.domainWithoutSuffix ?? undefined,
    subdomain: info.subdomain || undefined,
  }
}

/** True when the text ends with a suffix recognised as an ICANN suffix or a reserved example name. */
export function looksLikeDomain(text: string): boolean {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(text)) return false
  const info = parse(text.toLowerCase(), { allowPrivateDomains: false })
  if (!info.domain || !info.publicSuffix) return false
  return info.isIcann === true || RESERVED_SUFFIXES.has(info.publicSuffix)
}

/**
 * Returns a domain name embedded in the subdomain part of a hostname, e.g.
 * `northwind-bank.example` in `northwind-bank.example.attacker.test`.
 */
export function embeddedDomain(host: string | undefined): string | undefined {
  const parts = domainParts(host)
  if (!parts?.subdomain || !parts.subdomain.includes('.')) return undefined
  const labels = parts.subdomain.split('.')
  for (let start = 0; start < labels.length - 1; start++) {
    const candidate = labels.slice(start).join('.')
    if (looksLikeDomain(candidate)) {
      const embedded = parse(candidate, { allowPrivateDomains: false }).domain
      if (embedded && embedded !== parts.registrableDomain) return embedded
    }
  }
  return undefined
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  const previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0]
    previous[0] = i
    for (let j = 1; j <= b.length; j++) {
      const above = previous[j]
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1))
      diagonal = above
    }
  }
  return previous[b.length]
}

export type LookalikeKind = 'substitution' | 'edit-distance' | 'same-name-different-suffix' | 'combination' | 'homograph'

export interface LookalikeMatch {
  kind: LookalikeKind
  candidate: string
  reference: string
  explanation: string
}

const MIN_LABEL_LENGTH = 5

/**
 * Compares two domains at the registrable-domain level. Returns a match when
 * they differ but look alike. Rules (deterministic, see identity analysis docs):
 * - `substitution`: labels differ but are equal after replacing confusable characters
 *   and sequences (rn→m, 0→o, 1→l, Cyrillic о→o, …).
 * - `edit-distance`: labels of at least 5 characters differing by 1 edit (labels of
 *   5–7 characters) or up to 2 edits (labels of 8+ characters).
 * - `same-name-different-suffix`: identical label under a different public suffix.
 * - `combination`: one label contains the other as a hyphen-separated part
 *   (e.g. `northwind-bank-secure` contains `northwind-bank`).
 */
export function compareLookalike(candidateDomain: string, referenceDomain: string): LookalikeMatch | undefined {
  const a = domainParts(candidateDomain)
  const b = domainParts(referenceDomain)
  if (!a?.registrableDomain || !b?.registrableDomain || !a.label || !b.label) return undefined
  if (a.registrableDomain === b.registrableDomain) return undefined
  const labelA = hostToUnicode(a.label)
  const labelB = hostToUnicode(b.label)
  const base = { candidate: a.registrableDomain, reference: b.registrableDomain }
  if (labelA === labelB) {
    return { ...base, kind: 'same-name-different-suffix', explanation: `"${a.registrableDomain}" uses the same name as "${b.registrableDomain}" under a different suffix.` }
  }
  if (skeleton(labelA) === skeleton(labelB)) {
    return { ...base, kind: 'substitution', explanation: `"${labelA}" becomes identical to "${labelB}" when visually similar characters (for example rn/m, 0/o, 1/l or look-alike letters from other scripts) are normalised.` }
  }
  const shortest = Math.min(labelA.length, labelB.length)
  if (shortest >= MIN_LABEL_LENGTH) {
    const distance = levenshtein(labelA, labelB)
    const allowed = shortest >= 8 ? 2 : 1
    if (distance <= allowed) {
      return { ...base, kind: 'edit-distance', explanation: `"${labelA}" differs from "${labelB}" by ${distance} character edit${distance === 1 ? '' : 's'}.` }
    }
  }
  const [longer, shorter] = labelA.length >= labelB.length ? [labelA, labelB] : [labelB, labelA]
  if (shorter.length >= MIN_LABEL_LENGTH && longer !== shorter && (longer.startsWith(`${shorter}-`) || longer.endsWith(`-${shorter}`) || longer.includes(`-${shorter}-`))) {
    return { ...base, kind: 'combination', explanation: `"${longer}" combines the name "${shorter}" with extra words, a common way to create convincing lookalike domains.` }
  }
  return undefined
}

export interface HomographCheck {
  unicode: string
  ascii: string
  punycode: boolean
  internationalised: boolean
  mixedScript: boolean
  scripts: string[]
  confusables: ReturnType<typeof findConfusables>
  /** Some label could be rendered entirely with Latin lookalikes (whole-script confusable). */
  wholeScriptConfusable: boolean
  /** Mixed scripts or a whole-script confusable label: a likely homograph. */
  lookalikeRisk: boolean
}

function isWholeScriptConfusable(label: string): boolean {
  if (!hasNonAscii(label)) return false
  const confusables = findConfusables(label)
  if (confusables.length === 0) return false
  for (const char of label) {
    if (/[a-z0-9-]/.test(char)) continue
    if (!confusables.some(hit => hit.character === char)) return false
  }
  return true
}

/** Examines a hostname for internationalised, mixed-script and confusable characters. */
export function homographCheck(host: string): HomographCheck {
  const ascii = hostToAscii(host)
  const unicode = hostToUnicode(ascii)
  const labels = unicode.split('.')
  const mixedScript = labels.some(isSuspiciousMixedScript)
  const wholeScriptConfusable = labels.some(isWholeScriptConfusable)
  return {
    unicode,
    ascii,
    punycode: ascii.split('.').some(label => label.startsWith('xn--')),
    internationalised: hasNonAscii(unicode),
    mixedScript,
    scripts: scriptsIn(unicode),
    confusables: findConfusables(unicode),
    wholeScriptConfusable,
    lookalikeRisk: mixedScript || wholeScriptConfusable,
  }
}

