import { parseHeaderBlock } from '../../../src/core/email/normalisation/headers'
import { buildMessage } from '../../../src/core/email/normalisation/message'
import type { EmailMessage } from '../../../src/core/email/models/email'
import type { AnalysisResult, AuthResultEntry, ReceivedHop } from '../../../src/core/analysis/types'
import { parseIp } from '../../../src/utils/ip'

/** Builds an EmailMessage from a CRLF raw message, keeping the exact body bytes. */
export function messageFromRaw(raw: string, options: { rawBody?: boolean; completeHeaders?: boolean } = {}): EmailMessage {
  const split = raw.indexOf('\r\n\r\n')
  const headerText = split >= 0 ? raw.slice(0, split) : raw
  const rawBody = split >= 0 ? raw.slice(split + 4) : ''
  const block = parseHeaderBlock(headerText)
  const hasBody = options.rawBody ?? true
  return buildMessage({
    rawHeaders: block.rawHeaders,
    headers: block.headers,
    source: { kind: 'paste', format: hasBody ? 'eml' : 'raw-headers' },
    rawBody: hasBody ? rawBody : undefined,
    capabilities: { completeHeaders: options.completeHeaders ?? true, rawBody: hasBody, headers: true },
  })
}

export function hop(partial: Partial<ReceivedHop> & { ip?: string }): ReceivedHop {
  const { ip, ...rest } = partial
  return {
    headerIndex: 0,
    hopNumber: 1,
    raw: '',
    confidence: 'medium',
    trust: 'unknown',
    warnings: [],
    fromIp: ip ? parseIp(ip) : undefined,
    ...rest,
  } as ReceivedHop
}

export function analysisFor(hops: ReceivedHop[], reported: Partial<AuthResultEntry>[] = []): Pick<AnalysisResult, 'routing' | 'authentication'> {
  const entries = reported.map(entry => ({ sourceType: 'reported', properties: {}, ...entry }) as AuthResultEntry)
  return {
    routing: { hops } as unknown as AnalysisResult['routing'],
    authentication: {
      spf: entries.filter(entry => entry.protocol === 'spf'),
      dkim: entries.filter(entry => entry.protocol === 'dkim'),
      dmarc: entries.filter(entry => entry.protocol === 'dmarc'),
    } as unknown as AnalysisResult['authentication'],
  }
}
