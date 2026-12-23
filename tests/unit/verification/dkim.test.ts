// @vitest-environment node
import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { binaryToBytes, canonicaliseBody, canonicaliseHeader, type CanonicalisationAlgorithm } from '../../../src/core/analysis/dkim/canonicalise'
import { parseDkimKeyRecord, verifyDkimSignature } from '../../../src/core/analysis/dkim/verify'
import { createMockResolver, type MockDnsRecords } from '../../../src/core/dns/mock'
import { createRunResolver } from '../../../src/core/dns/cache'
import { DKIM_SAMPLE_DNS, DKIM_SAMPLE_MESSAGE } from '../../../src/core/dns/sampleRecords'
import { getHeaders } from '../../../src/core/email/models/email'
import { messageFromRaw } from './helpers'

const NOW = 1767261600

function base64(bytes: ArrayBuffer | Uint8Array): string {
  return Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString('base64')
}

async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', binaryToBytes(text))
}

interface SignOptions {
  algorithm?: 'rsa-sha256' | 'ed25519-sha256' | 'rsa-sha1'
  canon?: `${CanonicalisationAlgorithm}/${CanonicalisationAlgorithm}`
  signed?: string[]
  domain?: string
  selector?: string
  bodyLength?: number
}

const HEADERS = [
  'From: Example Sender <sender@example.com>',
  'To: recipient@example.net',
  'Subject:  Quarterly   report ',
  'Date: Thu, 01 Jan 2026 10:00:00 +0000',
  'Message-ID: <test.1@example.com>',
]
const BODY = 'Hello,  \r\n\r\nThe report is attached.\t\r\n\r\n\r\n'

/** Independent signer using the RFC-vector-checked canonicalisation functions. */
async function sign(key: CryptoKey, headers: string[], body: string, options: SignOptions = {}): Promise<string> {
  const algorithm = options.algorithm ?? 'rsa-sha256'
  const [headerCanon, bodyCanon] = (options.canon ?? 'relaxed/relaxed').split('/') as CanonicalisationAlgorithm[]
  const signed = options.signed ?? ['from', 'to', 'subject', 'date', 'message-id']
  let canonicalBody = canonicaliseBody(body, bodyCanon)
  if (options.bodyLength !== undefined) canonicalBody = canonicalBody.slice(0, options.bodyLength)
  const bh = base64(await sha256(canonicalBody))
  const sigHeader = `DKIM-Signature: v=1; a=${algorithm}; c=${headerCanon}/${bodyCanon}; d=${options.domain ?? 'example.com'}; s=${options.selector ?? 'sel'};\r\n t=${NOW}; ${options.bodyLength !== undefined ? `l=${options.bodyLength}; ` : ''}h=${signed.join(':')};\r\n bh=${bh};\r\n b=`

  const remaining = [...headers]
  let data = ''
  for (const name of signed) {
    let index = -1
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (remaining[i].slice(0, remaining[i].indexOf(':')).trim().toLowerCase() === name) { index = i; break }
    }
    if (index === -1) continue
    data += canonicaliseHeader(remaining[index], headerCanon)
    remaining.splice(index, 1)
  }
  data += canonicaliseHeader(sigHeader, headerCanon).replace(/\r\n$/, '')
  const bytes = binaryToBytes(data)
  let signature: ArrayBuffer
  if (algorithm === 'ed25519-sha256') signature = await crypto.subtle.sign('Ed25519', key, await crypto.subtle.digest('SHA-256', bytes))
  else signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, bytes)
  return [`${sigHeader}${base64(signature)}`, ...headers, '', body].join('\r\n')
}

async function rsaKeys(hash = 'SHA-256') {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash },
    true,
    ['sign', 'verify'],
  )
  const spki = base64(await crypto.subtle.exportKey('spki', pair.publicKey))
  return { privateKey: pair.privateKey, record: `v=DKIM1; k=rsa; p=${spki}` }
}

async function verifyRaw(raw: string, records: MockDnsRecords, options: { rawBody?: boolean } = {}) {
  const message = messageFromRaw(raw, options)
  const run = createRunResolver(createMockResolver(records))
  const [header] = getHeaders(message, 'dkim-signature')
  return verifyDkimSignature(message, header, run.query, { nowSeconds: NOW })
}

describe('DKIM canonicalisation (RFC 6376 section 3.4.5 examples)', () => {
  it('canonicalises headers', () => {
    expect(canonicaliseHeader('A: X', 'relaxed') + canonicaliseHeader('B : Y\t\r\n\tZ  ', 'relaxed')).toBe('a:X\r\nb:Y Z\r\n')
    expect(canonicaliseHeader('A: X', 'simple') + canonicaliseHeader('B : Y\t\r\n\tZ  ', 'simple')).toBe('A: X\r\nB : Y\t\r\n\tZ  \r\n')
  })

  it('canonicalises bodies', () => {
    const body = ' C \r\nD \t E\r\n\r\n\r\n'
    expect(canonicaliseBody(body, 'relaxed')).toBe(' C\r\nD E\r\n')
    expect(canonicaliseBody(body, 'simple')).toBe(' C \r\nD \t E\r\n')
  })

  it('produces the well-known empty body hashes', async () => {
    expect(base64(await sha256(canonicaliseBody('', 'simple')))).toBe('frcCV1k9oG9oKj3dpUqdJg1PxRT2RSN/XKdLCPjaYaY=')
    expect(base64(await sha256(canonicaliseBody('', 'relaxed')))).toBe('47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=')
  })
})

describe('parseDkimKeyRecord', () => {
  it('parses flags, revocation and hash restrictions', () => {
    const record = parseDkimKeyRecord('v=DKIM1; k=rsa; t=y:s; h=sha256; p=')
    expect(record.revoked).toBe(true)
    expect(record.testing).toBe(true)
    expect(record.strictIdentity).toBe(true)
    expect(record.hashAlgorithms).toEqual(['sha256'])
  })
})

describe('RFC 8463 Appendix A test vector', () => {
  const raw = [
    'DKIM-Signature: v=1; a=ed25519-sha256; c=relaxed/relaxed;',
    ' d=football.example.com; i=@football.example.com;',
    ' q=dns/txt; s=brisbane; t=1528637909; h=from : to :',
    ' subject : date : message-id : from : subject : date;',
    ' bh=2jUSOH9NhtVGCQWNr9BrIAPreKQjO6Sn7XIkfJVOzv8=;',
    ' b=/gCrinpcQOoIfuHNQIbq4pgh9kyIK3AQUdt9OdqQehSwhEIug4D11Bus',
    ' Fa3bT3FY5OsU7ZbnKELq+eXdp1Q1Dw==',
    'DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed;',
    ' d=football.example.com; i=@football.example.com;',
    ' q=dns/txt; s=test; t=1528637909; h=from : to : subject :',
    ' date : message-id : from : subject : date;',
    ' bh=2jUSOH9NhtVGCQWNr9BrIAPreKQjO6Sn7XIkfJVOzv8=;',
    ' b=F45dVWDfMbQDGHJFlXUNB2HKfbCeLRyhDXgFpEL8GwpsRe0IeIixNTe3',
    ' DhCVlUrSjV4BwcVcOF6+FF3Zo9Rpo1tFOeS9mPYQTnGdaSGsgeefOsk2Jz',
    ' dA+L10TeYt9BgDfQNZtKdN1WO//KgIqXP7OdEFE4LjFYNcUxZQ4FADY+8=',
    'From: Joe SixPack <joe@football.example.com>',
    'To: Suzie Q <suzie@shopping.example.net>',
    'Subject: Is dinner ready?',
    'Date: Fri, 11 Jul 2003 21:00:37 -0700 (PDT)',
    'Message-ID: <20030712040037.46341.5F8J@football.example.com>',
    '',
    'Hi.',
    '',
    'We lost the game.  Are you hungry yet?',
    '',
    'Joe.',
    '',
  ].join('\r\n')
  const records: MockDnsRecords = {
    'brisbane._domainkey.football.example.com': { TXT: ['v=DKIM1; k=ed25519; p=11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo='] },
    'test._domainkey.football.example.com': {
      TXT: ['v=DKIM1; k=rsa; p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDkHlOQoBTzWRiGs5V6NpP3idY6Wk08a5qhdR6wy5bdOKb2jLQiY/J16JYi0Qvx/byYzCNb3W91y3FutACDfzwQ/BC/e/8uBsCR+yz1Lxj+PL6lHvqMKrM3rG4hstT5QjvHO9PzoxZyVYLzBfO2EeC3Ip3G+2kryOTIKT+l/K4w3QIDAQAB'],
    },
  }

  it('verifies both the Ed25519 and the RSA signature', async () => {
    const message = messageFromRaw(raw)
    const run = createRunResolver(createMockResolver(records))
    const [ed, rsa] = getHeaders(message, 'dkim-signature')
    const edResult = await verifyDkimSignature(message, ed, run.query, { nowSeconds: NOW })
    const rsaResult = await verifyDkimSignature(message, rsa, run.query, { nowSeconds: NOW })
    expect(edResult.result).toBe('pass')
    expect(edResult.keyType).toBe('ed25519')
    expect(rsaResult.result).toBe('pass')
    expect(rsaResult.keyBits).toBe(1024)
  })
})

describe('verifyDkimSignature with generated keys', () => {
  it('passes for RSA-2048 relaxed/relaxed and simple/simple', async () => {
    const { privateKey, record } = await rsaKeys()
    const records = { 'sel._domainkey.example.com': { TXT: [record] } }
    for (const canon of ['relaxed/relaxed', 'simple/simple', 'relaxed/simple', 'simple/relaxed'] as const) {
      const result = await verifyRaw(await sign(privateKey, HEADERS, BODY, { canon }), records)
      expect(result.result, canon).toBe('pass')
      expect(result.keyBits).toBe(2048)
    }
  })

  it('distinguishes simple from relaxed when whitespace changes in transit', async () => {
    const { privateKey, record } = await rsaKeys()
    const records = { 'sel._domainkey.example.com': { TXT: [record] } }
    const relaxed = await sign(privateKey, HEADERS, BODY, { canon: 'relaxed/relaxed' })
    const simple = await sign(privateKey, HEADERS, BODY, { canon: 'simple/simple' })
    const rewrap = (raw: string) => raw.replace('Subject:  Quarterly   report ', 'Subject: Quarterly report').replace('Hello,  \r\n', 'Hello, \r\n')
    expect((await verifyRaw(rewrap(relaxed), records)).result).toBe('pass')
    const simpleResult = await verifyRaw(rewrap(simple), records)
    expect(simpleResult.result).toBe('fail')
    expect(simpleResult.bodyHashMatches).toBe(false)
  })

  it('passes for Ed25519', async () => {
    const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']) as CryptoKeyPair
    const raw = base64(await crypto.subtle.exportKey('raw', pair.publicKey))
    const records = { 'ed._domainkey.example.com': { TXT: [`v=DKIM1; k=ed25519; p=${raw}`] } }
    const signed = await sign(pair.privateKey, HEADERS, BODY, { algorithm: 'ed25519-sha256', selector: 'ed' })
    expect((await verifyRaw(signed, records)).result).toBe('pass')
    expect((await verifyRaw(signed.replace('Quarterly', 'Annual'), records)).result).toBe('fail')
  })

  it('fails when the body or a signed header is tampered with', async () => {
    const { privateKey, record } = await rsaKeys()
    const records = { 'sel._domainkey.example.com': { TXT: [record] } }
    const signed = await sign(privateKey, HEADERS, BODY)
    const body = await verifyRaw(signed.replace('The report is attached.', 'The invoice is attached.'), records)
    expect(body.result).toBe('fail')
    expect(body.bodyHashMatches).toBe(false)
    const header = await verifyRaw(signed.replace('sender@example.com', 'attacker@example.org'), records)
    expect(header.result).toBe('fail')
    expect(header.bodyHashMatches).toBe(true)
  })

  it('respects over-signing: an added header breaks the signature, an unsigned one does not', async () => {
    const { privateKey, record } = await rsaKeys()
    const records = { 'sel._domainkey.example.com': { TXT: [record] } }
    const signed = await sign(privateKey, HEADERS, BODY, { signed: ['from', 'subject', 'subject', 'date'] })
    expect((await verifyRaw(signed, records)).result).toBe('pass')
    const withExtraSubject = signed.replace('Subject:  Quarterly', 'Subject: Urgent\r\nSubject:  Quarterly')
    expect((await verifyRaw(withExtraSubject, records)).result).toBe('fail')
    const withUnsigned = signed.replace('To: recipient', 'X-Mailer: test\r\nTo: recipient')
    expect((await verifyRaw(withUnsigned, records)).result).toBe('pass')
  })

  it('honours l= and notes the unsigned tail', async () => {
    const { privateKey, record } = await rsaKeys()
    const records = { 'sel._domainkey.example.com': { TXT: [record] } }
    const signed = await sign(privateKey, HEADERS, BODY, { bodyLength: 10 })
    const result = await verifyRaw(signed.replace(/\r\n$/, '\r\nAppended content\r\n'), records)
    expect(result.result).toBe('pass')
    expect(result.limitations.join(' ')).toMatch(/l=/)
  })

  it('never passes rsa-sha1 (RFC 8301)', async () => {
    const { privateKey, record } = await rsaKeys('SHA-1')
    const signed = await sign(privateKey, HEADERS, BODY, { algorithm: 'rsa-sha1' })
    const result = await verifyRaw(signed, { 'sel._domainkey.example.com': { TXT: [record] } })
    expect(result.result).toBe('policy')
    expect(result.explanation).toMatch(/8301/)
  })

  it('reports a revoked key as permerror and a missing key as permerror', async () => {
    const { privateKey } = await rsaKeys()
    const signed = await sign(privateKey, HEADERS, BODY)
    expect((await verifyRaw(signed, { 'sel._domainkey.example.com': { TXT: ['v=DKIM1; k=rsa; p='] } })).result).toBe('permerror')
    expect((await verifyRaw(signed, {})).result).toBe('permerror')
  })

  it('fails RSA keys shorter than 1024 bits', async () => {
    const { privateKey } = await rsaKeys()
    const weak = generateKeyPairSync('rsa', { modulusLength: 512 }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
    const result = await verifyRaw(await sign(privateKey, HEADERS, BODY), { 'sel._domainkey.example.com': { TXT: [`v=DKIM1; p=${weak}`] } })
    expect(result.result).toBe('fail')
    expect(result.keyBits).toBe(512)
  })

  it('returns temperror on DNS failure and flags testing keys', async () => {
    const { privateKey, record } = await rsaKeys()
    const signed = await sign(privateKey, HEADERS, BODY)
    expect((await verifyRaw(signed, { 'sel._domainkey.example.com': { status: 'SERVFAIL' } })).result).toBe('temperror')
    const testing = await verifyRaw(signed, { 'sel._domainkey.example.com': { TXT: [record.replace('k=rsa;', 'k=rsa; t=y;')] } })
    expect(testing.result).toBe('pass')
    expect(testing.testing).toBe(true)
  })

  it('cannot verify without the raw body', async () => {
    const { privateKey, record } = await rsaKeys()
    const result = await verifyRaw(await sign(privateKey, HEADERS, BODY), { 'sel._domainkey.example.com': { TXT: [record] } }, { rawBody: false })
    expect(result.result).toBe('none')
    expect(result.unverifiable).toBe(true)
  })
})

describe('DKIM sample fixture', () => {
  it('DKIM_SAMPLE_MESSAGE verifies with DKIM_SAMPLE_DNS', async () => {
    const result = await verifyRaw(DKIM_SAMPLE_MESSAGE, DKIM_SAMPLE_DNS)
    expect(result.result).toBe('pass')
    expect(result.domain).toBe('northwind-bank.example')
    expect(result.selector).toBe('mt2026')
  })
})
