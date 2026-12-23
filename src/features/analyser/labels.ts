import type { AnalyserSection, Assessment, FindingCategory, FindingKind, HopTrust } from '../../core/analysis/types'
import type { DateValue, EmailFormat } from '../../core/email/models/email'

export const FORMAT_LABELS: Record<EmailFormat, string> = {
  'raw-headers': 'Raw headers / message text',
  eml: 'EML (RFC 5322 message)',
  mbox: 'MBOX mailbox',
  msg: 'Outlook MSG',
  pst: 'Outlook PST',
  ost: 'Outlook OST',
  unknown: 'Unknown format',
}

export const SECTION_LABELS: Record<AnalyserSection | 'export', string> = {
  overview: 'Overview',
  headers: 'Header Inspector',
  routing: 'Routing',
  authentication: 'Authentication',
  identity: 'Sender Identity',
  urls: 'URLs',
  findings: 'Findings',
  raw: 'Raw Data',
  export: 'Export',
}

export const ASSESSMENT_LABELS: Record<Assessment, string> = {
  'insufficient-evidence': 'Insufficient evidence',
  'no-significant-indicators': 'No significant indicators found',
  'some-indicators': 'Some indicators worth checking',
  suspicious: 'Suspicious',
  'highly-suspicious': 'Highly suspicious',
}

export const KIND_LABELS: Record<FindingKind, string> = {
  'suspicious-indicator': 'Suspicious indicator',
  'authentication-failure': 'Authentication failure',
  'cryptographic-result': 'Cryptographic verification result',
  'potentially-malicious': 'Potentially malicious characteristic',
  inconclusive: 'Inconclusive',
  informational: 'Informational',
}

export const CATEGORY_LABELS: Record<FindingCategory, string> = {
  parsing: 'Parsing',
  headers: 'Headers',
  routing: 'Routing',
  authentication: 'Authentication',
  identity: 'Identity',
  urls: 'URLs',
  attachments: 'Attachments',
}

export const TRUST_LABELS: Record<HopTrust, string> = {
  trusted: 'Trusted',
  untrusted: 'Untrusted',
  unknown: 'Unknown',
}

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || bytes < 0 || !Number.isFinite(bytes)) return 'Unknown'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KiB', 'MiB', 'GiB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}

export function formatDateValue(date: DateValue | undefined): string {
  if (!date) return '—'
  if (!date.valid || !date.iso) return `${date.raw} (could not be parsed)`
  return formatIso(date.iso)
}

export function formatIso(iso: string | undefined): string {
  if (!iso) return '—'
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return `${parsed.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC').replace(/Z$/, ' UTC')}`
}
