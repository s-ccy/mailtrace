import { DOH_PROVIDERS, createDohResolver, getDohProvider } from '../../core/dns/doh'
import { createMockResolver } from '../../core/dns/mock'
import { DKIM_SAMPLE_DNS } from '../../core/dns/sampleRecords'
import type { DnsQueryLog, DnsResolver } from '../../core/dns/types'
import type { Settings } from '../../app/settings/schema'

export const DEMO_RESOLVER_LABEL = 'Demonstration resolver (offline, sample data only)'

export interface ResolverDescription {
  label: string
  /** Where queries go; undefined for the offline demonstration resolver. */
  endpoint?: string
  offline: boolean
}

export function describeResolver(settings: Settings): ResolverDescription {
  const { provider, customEndpoint } = settings.onlineVerification
  if (provider === 'demo') return { label: DEMO_RESOLVER_LABEL, offline: true }
  if (provider === 'custom') return { label: 'Custom DNS-over-HTTPS resolver', endpoint: customEndpoint || undefined, offline: false }
  const known = getDohProvider(provider) ?? DOH_PROVIDERS[0]
  return { label: known.label, endpoint: known.endpoint, offline: false }
}

/** Builds the resolver selected in Settings. Throws with a user-facing message when misconfigured. */
export function createResolverFromSettings(settings: Settings, onQuery?: (entry: DnsQueryLog) => void): DnsResolver {
  const { provider, customEndpoint } = settings.onlineVerification
  const timeoutMs = Math.min(settings.limits.timeoutSeconds, 30) * 1000
  if (provider === 'demo') {
    const mock = createMockResolver(DKIM_SAMPLE_DNS, { id: 'demo', label: DEMO_RESOLVER_LABEL, delayMs: 50 })
    return {
      id: mock.id,
      label: mock.label,
      async query(name, type, signal) {
        const started = Date.now()
        const response = await mock.query(name, type, signal)
        onQuery?.({ name, type, status: response.status, at: new Date(started).toISOString(), durationMs: Date.now() - started })
        return response
      },
    }
  }
  if (provider === 'custom') {
    if (!customEndpoint) throw new Error('No custom DNS-over-HTTPS endpoint is configured. Set one in Settings.')
    return createDohResolver(customEndpoint, { timeoutMs, onQuery })
  }
  return createDohResolver(getDohProvider(provider) ?? DOH_PROVIDERS[0], { timeoutMs, onQuery })
}
