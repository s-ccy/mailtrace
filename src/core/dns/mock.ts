import type { DnsAnswer, DnsRecordType, DnsResolver, DnsStatus } from './types'

export type MockDnsEntry = Partial<Record<DnsRecordType, string[]>> & {
  /** Forces a response code for every query to this name (e.g. SERVFAIL). */
  status?: DnsStatus
}

/** Records keyed by DNS name (case-insensitive, trailing dot optional). Unknown names give NXDOMAIN. */
export type MockDnsRecords = Record<string, MockDnsEntry>

export interface MockResolverOptions {
  id?: string
  label?: string
  /** Simulated latency in milliseconds. */
  delayMs?: number
}

/** Offline resolver for tests and sample walkthroughs; never touches the network. */
export function createMockResolver(records: MockDnsRecords, options: MockResolverOptions = {}): DnsResolver & { readonly calls: { name: string; type: DnsRecordType }[] } {
  const table = new Map<string, MockDnsEntry>()
  for (const [name, entry] of Object.entries(records)) table.set(name.toLowerCase().replace(/\.$/, ''), entry)
  const calls: { name: string; type: DnsRecordType }[] = []
  return {
    id: options.id ?? 'mock',
    label: options.label ?? 'Offline mock resolver (sample data)',
    calls,
    async query(name, type, signal) {
      calls.push({ name, type })
      if (options.delayMs) await new Promise(resolve => setTimeout(resolve, options.delayMs))
      if (signal?.aborted) return { status: 'ERROR', answers: [], error: 'The lookup was cancelled.' }
      const key = name.toLowerCase().replace(/\.$/, '')
      const entry = table.get(key)
      if (!entry) return { status: 'NXDOMAIN', answers: [] }
      if (entry.status && entry.status !== 'NOERROR') {
        return { status: entry.status, answers: [], error: entry.status === 'ERROR' ? 'Simulated resolver error.' : undefined }
      }
      const answers: DnsAnswer[] = (entry[type] ?? []).map(data => ({ name: key, type, data, ttl: 300 }))
      return { status: 'NOERROR', answers }
    },
  }
}
