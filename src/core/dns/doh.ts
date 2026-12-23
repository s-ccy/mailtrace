import type { DnsAnswer, DnsQueryLog, DnsRecordType, DnsResolver, DnsResponse, DnsStatus, DohProvider } from './types'
import { normaliseQueryName } from './name'

/** Documented public JSON DNS-over-HTTPS providers. Online lookups are always opt-in. */
export const DOH_PROVIDERS: readonly DohProvider[] = [
  {
    id: 'cloudflare',
    label: 'Cloudflare (1.1.1.1)',
    endpoint: 'https://cloudflare-dns.com/dns-query',
    documentation: 'https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/',
  },
  {
    id: 'google',
    label: 'Google Public DNS',
    endpoint: 'https://dns.google/resolve',
    documentation: 'https://developers.google.com/speed/public-dns/docs/doh/json',
  },
]

export function getDohProvider(id: string): DohProvider | undefined {
  return DOH_PROVIDERS.find(provider => provider.id === id)
}

export const DNS_TYPE_CODES: Record<DnsRecordType, number> = { A: 1, PTR: 12, MX: 15, TXT: 16, AAAA: 28 }

const RCODES: Record<number, DnsStatus> = { 0: 'NOERROR', 2: 'SERVFAIL', 3: 'NXDOMAIN', 5: 'REFUSED' }

export interface DohResolverOptions {
  /** Per-query timeout in milliseconds (default 8000). */
  timeoutMs?: number
  fetchImpl?: typeof fetch
  /** Receives one entry per completed query (names and types only). */
  onQuery?: (entry: DnsQueryLog) => void
}

/**
 * Validates a DoH endpoint: HTTPS only, no embedded credentials, no query string
 * or fragment (the resolver appends `?name=&type=`). Throws a descriptive error.
 */
export function validateDohEndpoint(endpoint: string): URL {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    throw new Error(`"${endpoint.slice(0, 80)}" is not a valid URL.`)
  }
  if (url.protocol !== 'https:') throw new Error('DNS-over-HTTPS endpoints must use https:.')
  if (url.username || url.password) throw new Error('DNS-over-HTTPS endpoints must not contain credentials.')
  if (url.search || url.hash) throw new Error('DNS-over-HTTPS endpoints must not contain a query string or fragment.')
  return url
}

/**
 * Decodes the presentation form of TXT data returned by JSON DoH APIs. Providers
 * return either `"part1" "part2"` (quoted character-strings, possibly with
 * `\"` and `\DDD` escapes) or the already-concatenated text.
 */
export function parseTxtData(data: string): string {
  const text = data.trim()
  if (!text.startsWith('"')) return text
  let output = ''
  let i = 0
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i++
    if (i >= text.length) break
    if (text[i] !== '"') {
      // Unquoted segment: take up to the next whitespace.
      const start = i
      while (i < text.length && !/\s/.test(text[i])) i++
      output += text.slice(start, i)
      continue
    }
    i++
    while (i < text.length && text[i] !== '"') {
      if (text[i] === '\\' && i + 1 < text.length) {
        const digits = /^\d{3}/.exec(text.slice(i + 1, i + 4))
        if (digits) {
          output += String.fromCharCode(Number(digits[0]))
          i += 4
        } else {
          output += text[i + 1]
          i += 2
        }
        continue
      }
      output += text[i]
      i++
    }
    i++
  }
  return output
}

interface DohJsonAnswer {
  name?: unknown
  type?: unknown
  TTL?: unknown
  data?: unknown
}

function combineSignals(timeout: AbortSignal, external?: AbortSignal): AbortSignal {
  if (!external) return timeout
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([timeout, external])
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (timeout.aborted || external.aborted) controller.abort()
  timeout.addEventListener('abort', abort, { once: true })
  external.addEventListener('abort', abort, { once: true })
  return controller.signal
}

/** Converts a JSON DoH body into a DnsResponse (exported for tests). */
export function parseDohJson(body: unknown, type: DnsRecordType): DnsResponse {
  if (!body || typeof body !== 'object') return { status: 'ERROR', answers: [], error: 'Malformed DoH response.' }
  const record = body as { Status?: unknown; Answer?: unknown }
  if (typeof record.Status !== 'number') return { status: 'ERROR', answers: [], error: 'DoH response has no Status field.' }
  const status = RCODES[record.Status]
  if (!status) return { status: 'ERROR', answers: [], error: `Resolver returned DNS response code ${record.Status}.` }
  const answers: DnsAnswer[] = []
  if (status === 'NOERROR' && Array.isArray(record.Answer)) {
    for (const raw of record.Answer as DohJsonAnswer[]) {
      // CNAME and DNSSEC records may accompany the answer; keep only the requested type.
      if (raw?.type !== DNS_TYPE_CODES[type] || typeof raw.data !== 'string') continue
      const name = typeof raw.name === 'string' ? raw.name.replace(/\.$/, '') : ''
      const data = type === 'TXT' ? parseTxtData(raw.data) : raw.data.trim().replace(/\.$/, '')
      answers.push({ name, type, data, ttl: typeof raw.TTL === 'number' ? raw.TTL : undefined })
    }
  }
  return { status, answers }
}

/**
 * Creates a JSON DNS-over-HTTPS resolver. Only the query name and record type
 * are transmitted; never message content.
 */
export function createDohResolver(provider: DohProvider | string, options: DohResolverOptions = {}): DnsResolver {
  const endpoint = typeof provider === 'string' ? provider : provider.endpoint
  const url = validateDohEndpoint(endpoint)
  const id = typeof provider === 'string' ? `doh:${url.host}` : provider.id
  const label = typeof provider === 'string' ? `DoH resolver at ${url.host}` : provider.label
  const timeoutMs = options.timeoutMs ?? 8000
  const fetchImpl = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init))

  async function run(name: string, type: DnsRecordType, signal?: AbortSignal): Promise<DnsResponse> {
    const queryName = normaliseQueryName(name)
    if (!queryName) return { status: 'ERROR', answers: [], error: `"${name.slice(0, 80)}" is not a valid DNS name; it was not sent to the resolver.` }
    if (signal?.aborted) return { status: 'ERROR', answers: [], error: 'The lookup was cancelled.' }
    const timeoutController = new AbortController()
    const timer = setTimeout(() => timeoutController.abort(), timeoutMs)
    const requestUrl = new URL(url.href)
    requestUrl.searchParams.set('name', queryName)
    requestUrl.searchParams.set('type', type)
    try {
      const response = await fetchImpl(requestUrl.href, {
        method: 'GET',
        headers: { accept: 'application/dns-json' },
        signal: combineSignals(timeoutController.signal, signal),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      })
      if (!response.ok) return { status: 'ERROR', answers: [], error: `Resolver responded with HTTP ${response.status}.` }
      let body: unknown
      try {
        body = await response.json()
      } catch {
        return { status: 'ERROR', answers: [], error: 'Resolver response was not valid JSON.' }
      }
      return parseDohJson(body, type)
    } catch (error) {
      if (timeoutController.signal.aborted) return { status: 'ERROR', answers: [], error: `The lookup timed out after ${timeoutMs} ms.` }
      if (signal?.aborted) return { status: 'ERROR', answers: [], error: 'The lookup was cancelled.' }
      const detail = error instanceof Error ? error.message : String(error)
      return { status: 'ERROR', answers: [], error: `Network or CORS failure contacting the resolver (${detail}).` }
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    id,
    label,
    async query(name, type, signal) {
      const started = Date.now()
      const response = await run(name, type, signal)
      options.onQuery?.({ name, type, status: response.status, at: new Date(started).toISOString(), durationMs: Date.now() - started })
      return response
    },
  }
}
