export type DnsRecordType = 'TXT' | 'A' | 'AAAA' | 'MX' | 'PTR'

export interface DnsAnswer {
  name: string
  type: DnsRecordType
  /** TXT: concatenated character-strings without quotes. MX: "preference exchange". */
  data: string
  ttl?: number
}

export type DnsStatus = 'NOERROR' | 'NXDOMAIN' | 'SERVFAIL' | 'REFUSED' | 'ERROR'

export interface DnsResponse {
  status: DnsStatus
  answers: DnsAnswer[]
  /** Transport/CORS/timeout error description when status is ERROR. */
  error?: string
}

/** A resolver never receives email content: only DNS names and record types. */
export interface DnsResolver {
  readonly id: string
  readonly label: string
  query(name: string, type: DnsRecordType, signal?: AbortSignal): Promise<DnsResponse>
}

export interface DnsQueryLog {
  name: string
  type: DnsRecordType
  status: DnsStatus
  at: string
  /** Wall-clock duration of the lookup in milliseconds. */
  durationMs?: number
}

export interface DohProvider {
  id: string
  label: string
  /** JSON DoH endpoint accepting `?name=&type=` with `accept: application/dns-json`. */
  endpoint: string
  documentation: string
}
