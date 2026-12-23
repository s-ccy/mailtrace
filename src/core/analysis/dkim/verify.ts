import type { EmailMessage, HeaderField } from '../../email/models/email'
import type { DnsQueryFn } from '../../dns/cache'
import type { DkimSignatureInfo } from '../types'
import { parseDkimSignature, parseTagList } from './signature'
import {
  binaryToBytes, canonicaliseBody, canonicaliseHeader, headerTextToBytes, stripSignatureValue,
} from './canonicalise'

export type DkimResult = 'pass' | 'fail' | 'neutral' | 'temperror' | 'permerror' | 'policy' | 'none'

export interface DkimKeyRecord {
  raw: string
  tags: Record<string, string>
  keyType: string
  publicKey: string
  revoked: boolean
  testing: boolean
  strictIdentity: boolean
  hashAlgorithms?: string[]
  serviceTypes?: string[]
  problems: string[]
}

export interface DkimVerification {
  result: DkimResult
  explanation: string
  signature: DkimSignatureInfo
  domain?: string
  selector?: string
  keyName?: string
  keyRecord?: string
  keyType?: string
  keyBits?: number
  testing: boolean
  /** True when the input lacks the data needed for verification. */
  unverifiable?: boolean
  bodyHashMatches?: boolean
  computedBodyHash?: string
  evidence: string[]
  limitations: string[]
}

export interface DkimVerifyOptions {
  /** Analysis time (seconds); used only to note expired signatures. */
  nowSeconds?: number
}

type MessageInput = Pick<EmailMessage, 'headers' | 'rawBody' | 'capabilities'>

/** Parses a DKIM key record (RFC 6376 section 3.6.1). */
export function parseDkimKeyRecord(raw: string): DkimKeyRecord {
  const { tags, problems } = parseTagList(raw)
  const firstTag = /^\s*([A-Za-z][A-Za-z0-9_]*)\s*=/.exec(raw)?.[1]
  if (tags.v !== undefined && (tags.v !== 'DKIM1' || firstTag !== 'v')) problems.push('v= must be "DKIM1" and the first tag when present.')
  if (tags.p === undefined) problems.push('Required tag p= is missing.')
  const list = (value: string | undefined) => value?.split(':').map(item => item.trim().toLowerCase()).filter(Boolean)
  const flags = list(tags.t) ?? []
  const publicKey = (tags.p ?? '').replace(/\s+/g, '')
  return {
    raw,
    tags,
    keyType: (tags.k ?? 'rsa').trim().toLowerCase(),
    publicKey,
    revoked: tags.p !== undefined && publicKey === '',
    testing: flags.includes('y'),
    strictIdentity: flags.includes('s'),
    hashAlgorithms: list(tags.h),
    serviceTypes: list(tags.s),
    problems,
  }
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> | undefined {
  const clean = value.replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return undefined
  try {
    return binaryToBytes(atob(clean))
  } catch {
    return undefined
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function derLength(length: number): number[] {
  if (length < 0x80) return [length]
  const bytes: number[] = []
  for (let value = length; value > 0; value >>= 8) bytes.unshift(value & 0xff)
  return [0x80 | bytes.length, ...bytes]
}

/** Wraps a PKCS#1 RSAPublicKey in a SubjectPublicKeyInfo (some publishers omit the wrapper). */
function wrapPkcs1(pkcs1: Uint8Array): Uint8Array<ArrayBuffer> {
  const algorithm = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]
  const bitString = [0x03, ...derLength(pkcs1.length + 1), 0x00, ...pkcs1]
  const body = [...algorithm, ...bitString]
  return new Uint8Array([0x30, ...derLength(body.length), ...body])
}

/**
 * Selects header fields for the signature in h= order, taking repeated names
 * from the bottom of the header block upwards. Names listed more often than
 * they occur (over-signing) contribute nothing (RFC 6376 section 5.4.2).
 */
export function selectSignedHeaders(headers: HeaderField[], signedNames: string[]): { field?: HeaderField; name: string }[] {
  const used = new Map<string, number>()
  return signedNames.map(name => {
    const key = name.toLowerCase()
    const candidates = headers.filter(header => header.key === key)
    const count = used.get(key) ?? 0
    used.set(key, count + 1)
    return { name: key, field: candidates[candidates.length - 1 - count] }
  })
}

/** Builds the exact octets covered by the header hash (RFC 6376 section 3.7). */
export function buildSignedHeaderData(headers: HeaderField[], signatureHeader: HeaderField, signature: DkimSignatureInfo): string {
  const algorithm = signature.headerCanonicalisation
  let data = ''
  for (const { field } of selectSignedHeaders(headers, signature.signedHeaders)) {
    if (field) data += canonicaliseHeader(field.raw, algorithm)
  }
  return data + canonicaliseHeader(stripSignatureValue(signatureHeader.raw), algorithm).replace(/\r\n$/, '')
}

/** Canonicalises and optionally truncates (l=) the body for hashing. */
export function canonicalBodyFor(rawBody: string, signature: DkimSignatureInfo): { body: string; truncatedBy?: number; tooShort: boolean } {
  const body = canonicaliseBody(rawBody, signature.bodyCanonicalisation)
  if (signature.bodyLength === undefined) return { body, tooShort: false }
  if (signature.bodyLength > body.length) return { body, tooShort: true }
  return { body: body.slice(0, signature.bodyLength), truncatedBy: body.length - signature.bodyLength, tooShort: false }
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
}

const STANDARD_LIMITATIONS = [
  'The public key was retrieved today; the signer may have rotated or revoked it since the message was sent, which can make a once-valid signature fail now.',
  'A valid signature proves that the signing domain took responsibility for the signed content; it does not prove the message is safe or that the signing domain is the visible sender.',
]

/**
 * Independently verifies one DKIM-Signature field (RFC 6376 section 6, RFC 8301,
 * RFC 8463). Never throws: DNS failures become temperror, runtime limitations neutral.
 */
export async function verifyDkimSignature(
  message: MessageInput,
  signatureHeader: HeaderField,
  query: DnsQueryFn,
  options: DkimVerifyOptions = {},
): Promise<DkimVerification> {
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000)
  const signature = parseDkimSignature(signatureHeader, 0)
  const evidence: string[] = []
  const limitations = [...STANDARD_LIMITATIONS]
  const base = {
    signature,
    domain: signature.domain,
    selector: signature.selector,
    testing: false,
    evidence,
    limitations,
  }
  const done = (result: DkimResult, explanation: string, extra: Partial<DkimVerification> = {}): DkimVerification => ({ ...base, ...extra, result, explanation })

  evidence.push(`DKIM-Signature d=${signature.domain ?? '(missing)'} s=${signature.selector ?? '(missing)'} a=${signature.algorithm ?? '(missing)'} c=${signature.headerCanonicalisation}/${signature.bodyCanonicalisation}`)
  evidence.push(`Signed header fields (h=): ${signature.signedHeaders.join(':') || '(none)'}`)

  if (!message.capabilities.completeHeaders || !message.capabilities.rawBody || message.rawBody === undefined) {
    const missing = [
      !message.capabilities.completeHeaders ? 'the complete original header block' : undefined,
      !message.capabilities.rawBody || message.rawBody === undefined ? 'the original raw body bytes' : undefined,
    ].filter(Boolean).join(' and ')
    limitations.push('Cryptographic DKIM verification needs the exact original header fields and body bytes as transmitted.')
    return done('none', `Cannot verify this signature because ${missing} ${missing.includes(' and ') ? 'are' : 'is'} not available from this input (for example pasted headers or a converted format).`, { unverifiable: true })
  }

  const required = ['v', 'a', 'b', 'bh', 'd', 'h', 's'].filter(tag => !signature.tags[tag])
  if (required.length > 0) return done('permerror', `The signature is missing required tag(s): ${required.join(', ')}.`)
  if (signature.version !== '1') return done('permerror', `Unsupported DKIM version v=${signature.version}.`)
  if (!signature.signedHeaders.includes('from')) return done('permerror', 'The From header field is not covered by h=, which RFC 6376 requires.')
  const syntaxProblem = signature.problems.find(problem => /i= domain|Duplicate tag|Malformed tag|Invalid tag name|Unknown canonicalisation|not a valid number/.test(problem))
  if (syntaxProblem) return done('permerror', `The signature is malformed: ${syntaxProblem}`)

  const algorithm = signature.algorithm ?? ''
  if (algorithm === 'rsa-sha1') {
    return done('policy', 'The signature uses rsa-sha1. RFC 8301 forbids signing or verifying with SHA-1, so MailTrace does not treat it as valid; it is reported as a policy failure without cryptographic evaluation.')
  }
  if (algorithm !== 'rsa-sha256' && algorithm !== 'ed25519-sha256') return done('permerror', `Unsupported signing algorithm "${algorithm}".`)
  if (signature.queryMethods && !signature.queryMethods.toLowerCase().split(':').some(method => method.trim() === 'dns/txt')) {
    return done('permerror', `Unsupported key query method q=${signature.queryMethods}.`)
  }
  if (signature.expiration !== undefined && signature.expiration < nowSeconds) {
    limitations.push(`The signature expiration time (x=${signature.expiration}) has passed. A receiver at delivery time may have accepted it; MailTrace verifies the cryptography but notes the expiry.`)
  }
  if (signature.bodyLength !== undefined) {
    limitations.push('The signature uses l= (body length limit); content after the signed length is not protected and could have been appended by anyone.')
  }

  const signatureBytes = base64ToBytes(signature.signature ?? '')
  if (!signatureBytes || signatureBytes.length === 0) return done('permerror', 'The b= signature value is not valid base64.')

  // Body hash.
  const { body, tooShort, truncatedBy } = canonicalBodyFor(message.rawBody, signature)
  if (tooShort) return done('fail', `The canonicalised body is shorter than the signed length l=${signature.bodyLength}; the body has been altered.`)
  const computedBodyHash = bytesToBase64(await sha256(binaryToBytes(body)))
  const bodyHashMatches = computedBodyHash === signature.bodyHash
  evidence.push(`Body hash: computed ${computedBodyHash}, signature bh=${signature.bodyHash}${truncatedBy ? ` (${truncatedBy} octets after l= ignored)` : ''}`)
  if (!bodyHashMatches) {
    return done('fail', 'The body hash does not match bh=: the body was modified after signing (or the stored body differs from what was transmitted).', { bodyHashMatches, computedBodyHash })
  }

  // Key lookup.
  const keyName = `${signature.selector}._domainkey.${signature.domain}`
  const response = await query(keyName, 'TXT')
  evidence.push(`Key lookup ${keyName} TXT → ${response.status}${response.answers.length ? ` (${response.answers.length} record(s))` : ''}`)
  if (response.status === 'SERVFAIL' || response.status === 'ERROR' || response.status === 'REFUSED') {
    return done('temperror', `The public key lookup for ${keyName} failed (${response.error ?? response.status}).`, { bodyHashMatches, computedBodyHash, keyName })
  }
  const keyTexts = response.answers.map(answer => answer.data)
  if (response.status === 'NXDOMAIN' || keyTexts.length === 0) {
    return done('permerror', `No public key is published at ${keyName}. The key may have been removed since the message was sent, or the signature may be forged.`, { bodyHashMatches, computedBodyHash, keyName })
  }
  const keys = keyTexts.map(parseDkimKeyRecord)
  const key = keys.find(candidate => candidate.problems.length === 0) ?? keys[0]
  const keyExtra = { bodyHashMatches, computedBodyHash, keyName, keyRecord: key.raw, keyType: key.keyType, testing: key.testing }
  evidence.push(`Key record: ${key.raw.length > 160 ? `${key.raw.slice(0, 160)}…` : key.raw}`)
  if (key.testing) {
    limitations.push('The key record has t=y (testing mode): RFC 6376 says receivers must treat such messages like unsigned mail regardless of the result.')
  }
  if (key.problems.length > 0) return done('permerror', `The key record is invalid: ${key.problems.join(' ')}`, keyExtra)
  if (key.revoked) return done('permerror', `The key at ${keyName} has been revoked (empty p=).`, keyExtra)
  const expectedKeyType = algorithm === 'ed25519-sha256' ? 'ed25519' : 'rsa'
  if (key.keyType !== expectedKeyType) return done('permerror', `The key type k=${key.keyType} does not match the signature algorithm ${algorithm}.`, keyExtra)
  if (key.hashAlgorithms && !key.hashAlgorithms.includes('sha256')) return done('permerror', `The key record restricts hash algorithms to ${key.hashAlgorithms.join(':')}.`, keyExtra)
  if (key.serviceTypes && !key.serviceTypes.some(type => type === '*' || type === 'email')) return done('permerror', 'The key record is not valid for email (s=).', keyExtra)
  if (key.strictIdentity && signature.identity) {
    const identityDomain = signature.identity.slice(signature.identity.lastIndexOf('@') + 1).toLowerCase()
    if (identityDomain !== signature.domain) return done('permerror', 'The key has t=s, which requires the i= domain to equal d= exactly.', keyExtra)
  }
  const keyBytes = base64ToBytes(key.publicKey)
  if (!keyBytes) return done('permerror', 'The public key p= is not valid base64.', keyExtra)

  const subtle = globalThis.crypto?.subtle
  if (!subtle) return done('neutral', 'This runtime does not provide WebCrypto, so the signature cannot be checked.', keyExtra)

  const headerData = buildSignedHeaderData(message.headers, signatureHeader, signature)
  const headerBytes = headerTextToBytes(headerData)
  const missingHeaders = selectSignedHeaders(message.headers, signature.signedHeaders).filter(entry => !entry.field).map(entry => entry.name)
  if (missingHeaders.length > 0) evidence.push(`Over-signed or absent header names (contribute nothing): ${[...new Set(missingHeaders)].join(', ')}`)

  if (expectedKeyType === 'rsa') {
    let cryptoKey: CryptoKey
    try {
      cryptoKey = await subtle.importKey('spki', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
    } catch {
      try {
        cryptoKey = await subtle.importKey('spki', wrapPkcs1(keyBytes), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
      } catch {
        return done('permerror', 'The RSA public key could not be decoded.', keyExtra)
      }
    }
    const keyBits = (cryptoKey.algorithm as RsaHashedKeyAlgorithm).modulusLength
    evidence.push(`RSA key size: ${keyBits} bits`)
    if (keyBits < 1024) {
      return done('fail', `The RSA key is only ${keyBits} bits; RFC 8301 requires verifiers to reject keys shorter than 1024 bits.`, { ...keyExtra, keyBits })
    }
    const valid = await subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, signatureBytes, headerBytes)
    return valid
      ? done('pass', `The RSA-SHA256 signature by ${signature.domain} verified against the key at ${keyName}, and the body hash matched.`, { ...keyExtra, keyBits })
      : done('fail', 'The header signature did not verify: one or more signed header fields were modified, or the key has changed since signing.', { ...keyExtra, keyBits })
  }

  if (keyBytes.length !== 32) return done('permerror', `An Ed25519 key must be 32 bytes; this one is ${keyBytes.length}.`, keyExtra)
  let edKey: CryptoKey
  try {
    edKey = await subtle.importKey('raw', keyBytes, { name: 'Ed25519' }, false, ['verify'])
  } catch {
    limitations.push('Ed25519 (RFC 8463) is not supported by the WebCrypto implementation in this runtime.')
    return done('neutral', 'Ed25519 verification is unsupported in this runtime, so the signature could not be checked.', keyExtra)
  }
  // RFC 8463: Ed25519 signs the SHA-256 hash of the canonicalised header data.
  const digest = await sha256(headerBytes)
  let valid: boolean
  try {
    valid = await subtle.verify({ name: 'Ed25519' }, edKey, signatureBytes, digest)
  } catch {
    return done('neutral', 'Ed25519 verification failed to run in this runtime, so the signature could not be checked.', keyExtra)
  }
  return valid
    ? done('pass', `The Ed25519-SHA256 signature by ${signature.domain} verified against the key at ${keyName}, and the body hash matched.`, { ...keyExtra, keyBits: 256 })
    : done('fail', 'The header signature did not verify: one or more signed header fields were modified, or the key has changed since signing.', { ...keyExtra, keyBits: 256 })
}
