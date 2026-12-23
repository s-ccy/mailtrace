import type { DnsQueryLog, DnsRecordType, DnsResolver, DnsResponse } from './types'
import { normaliseQueryName } from './name'

export type DnsQueryFn = (name: string, type: DnsRecordType) => Promise<DnsResponse>

export interface RunResolver {
  query: DnsQueryFn
  /** One entry per distinct query sent to the underlying resolver. */
  readonly log: DnsQueryLog[]
}

/**
 * Wraps a resolver for a single verification run: validates and normalises
 * names, de-duplicates identical queries, records a query log and converts
 * resolver exceptions into ERROR responses so callers never throw on DNS failure.
 */
export function createRunResolver(resolver: DnsResolver, signal?: AbortSignal): RunResolver {
  const cache = new Map<string, Promise<DnsResponse>>()
  const log: DnsQueryLog[] = []

  const query: DnsQueryFn = (name, type) => {
    const normalised = normaliseQueryName(name)
    if (!normalised) {
      return Promise.resolve({ status: 'ERROR', answers: [], error: `"${name.slice(0, 80)}" is not a valid DNS name; no query was sent.` })
    }
    const key = `${type} ${normalised}`
    const cached = cache.get(key)
    if (cached) return cached
    const started = Date.now()
    const pending = (async (): Promise<DnsResponse> => {
      let response: DnsResponse
      try {
        response = await resolver.query(normalised, type, signal)
      } catch (error) {
        response = { status: 'ERROR', answers: [], error: error instanceof Error ? error.message : String(error) }
      }
      log.push({ name: normalised, type, status: response.status, at: new Date(started).toISOString(), durationMs: Date.now() - started })
      return response
    })()
    cache.set(key, pending)
    return pending
  }

  return { query, log }
}
