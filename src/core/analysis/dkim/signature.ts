import type { HeaderField } from '../../email/models/email'
import type { DkimSignatureInfo } from '../types'

export interface TagList {
  tags: Record<string, string>
  problems: string[]
}

/** Parses an RFC 6376 section 3.2 tag-list (also used by DKIM key and DMARC records). */
export function parseTagList(value: string): TagList {
  const tags: Record<string, string> = {}
  const problems: string[] = []
  for (const part of value.split(';')) {
    if (!part.trim()) continue
    const eq = part.indexOf('=')
    if (eq === -1) {
      problems.push(`Malformed tag "${part.trim().slice(0, 40)}" (missing "=").`)
      continue
    }
    const name = part.slice(0, eq).trim()
    const tagValue = part.slice(eq + 1).trim()
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
      problems.push(`Invalid tag name "${name.slice(0, 40)}".`)
      continue
    }
    if (Object.prototype.hasOwnProperty.call(tags, name)) {
      problems.push(`Duplicate tag "${name}" (invalid per RFC 6376 section 3.2).`)
      continue
    }
    tags[name] = tagValue
  }
  return { tags, problems }
}

const stripWsp = (value: string) => value.replace(/[ \t\r\n]+/g, '')

/** Extracts and validates the fields of a DKIM-Signature header (no cryptography). */
export function parseDkimSignature(header: HeaderField, nowSeconds = Math.floor(Date.now() / 1000)): DkimSignatureInfo {
  const { tags, problems } = parseTagList(header.value)
  for (const required of ['v', 'a', 'b', 'bh', 'd', 'h', 's']) {
    if (!tags[required]) problems.push(`Required tag "${required}=" is missing.`)
  }
  if (tags.v && tags.v !== '1') problems.push(`Unsupported version v=${tags.v}.`)
  const algorithm = tags.a?.toLowerCase()
  if (algorithm === 'rsa-sha1') problems.push('rsa-sha1 must not be used for signing (RFC 8301).')
  else if (algorithm && !['rsa-sha256', 'ed25519-sha256'].includes(algorithm)) problems.push(`Unknown signing algorithm "${algorithm}".`)

  const [headerCanon = 'simple', bodyCanon = 'simple'] = (tags.c ?? 'simple/simple').toLowerCase().split('/')
  const validCanon = (value: string): value is 'simple' | 'relaxed' => value === 'simple' || value === 'relaxed'
  if (!validCanon(headerCanon) || !validCanon(bodyCanon)) problems.push(`Unknown canonicalisation "${tags.c}".`)

  const signedHeaders = (tags.h ?? '').split(':').map(name => stripWsp(name).toLowerCase()).filter(Boolean)
  if (tags.h && !signedHeaders.includes('from')) problems.push('The From header field is not signed (required by RFC 6376 section 5.4).')

  const domain = tags.d ? stripWsp(tags.d).toLowerCase().replace(/\.$/, '') : undefined
  const identity = tags.i ? stripWsp(tags.i) : undefined
  if (identity && domain) {
    const identityDomain = identity.slice(identity.lastIndexOf('@') + 1).toLowerCase()
    if (identityDomain !== domain && !identityDomain.endsWith(`.${domain}`)) {
      problems.push(`i= domain "${identityDomain}" is not the same as or a subdomain of d= "${domain}".`)
    }
  }

  const numeric = (name: string) => {
    if (tags[name] === undefined) return undefined
    const text = stripWsp(tags[name])
    if (!/^\d{1,12}$/.test(text)) {
      problems.push(`Tag ${name}= is not a valid number.`)
      return undefined
    }
    return Number(text)
  }
  const timestamp = numeric('t')
  const expiration = numeric('x')
  const bodyLength = numeric('l')
  if (timestamp !== undefined && expiration !== undefined && expiration < timestamp) problems.push('Expiration (x=) is earlier than the signature timestamp (t=).')
  if (expiration !== undefined && expiration < nowSeconds) problems.push('Signature expiration time (x=) has passed.')
  if (bodyLength !== undefined) problems.push('Uses a body length limit (l=); content appended after the signed length is not protected.')

  return {
    raw: header.raw,
    headerIndex: header.index,
    tags,
    version: tags.v,
    algorithm,
    domain,
    selector: tags.s ? stripWsp(tags.s) : undefined,
    headerCanonicalisation: validCanon(headerCanon) ? headerCanon : 'simple',
    bodyCanonicalisation: validCanon(bodyCanon) ? bodyCanon : 'simple',
    signedHeaders,
    identity,
    bodyHash: tags.bh ? stripWsp(tags.bh) : undefined,
    signature: tags.b ? stripWsp(tags.b) : undefined,
    bodyLength,
    timestamp,
    expiration,
    queryMethods: tags.q,
    problems,
  }
}
