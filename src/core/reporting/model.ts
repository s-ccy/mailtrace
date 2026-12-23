import type { EmailMessage } from '../email/models/email'
import type { AnalysisResult } from '../analysis/types'
import { redactAddressesInText, stripUrlQueries } from '../../utils/format'

/** Version of the exported report structure (JSON and HTML share one model). */
export const REPORT_FORMAT_VERSION = '1.0'

export interface ReportOptions {
  /** Include unredacted addresses, full URLs, subject, raw headers and body text. Default false. */
  includeSensitive: boolean
  appVersion?: string
  /** ISO timestamp for the report; defaults to the analysis time for reproducible output. */
  generatedAt?: string
}

export const REPORT_DISCLAIMER =
  'This report describes technical indicators found by MailTrace. It is not a verdict that the message is safe or malicious. ' +
  'Reported authentication results are claims made by mail servers unless marked as independently verified. ' +
  'Received headers below the trust boundary can be forged and do not represent the complete physical path. ' +
  'Links were never visited and attachments were never opened.'

export const REDACTION_NOTE =
  'Sensitive data minimised: local parts of email addresses are redacted (e.g. j***@example.com), URL query strings and fragments are removed, ' +
  'and the subject, raw headers and body text are omitted. Domains, IP addresses and technical results are kept because they are needed for investigation.'

export interface ReportModel {
  reportFormatVersion: string
  generator: { name: 'MailTrace'; appVersion?: string; engineVersion: string }
  generatedAt: string
  includesSensitiveData: boolean
  disclaimer: string
  privacy: string
  analysis: AnalysisResult
  /** Present only with includeSensitive. */
  message?: { rawHeaders: string; bodyText?: string; bodyHtml?: string }
}

const OMITTED = '[omitted]'
/** Fields whose value is replaced entirely when sensitive data is excluded. */
const RAW_FIELDS = new Set(['raw', 'sourceHeader'])

function deepRedact(value: unknown, key?: string): unknown {
  if (typeof value === 'string') {
    if (key && RAW_FIELDS.has(key)) return OMITTED
    return stripUrlQueries(redactAddressesInText(value))
  }
  if (Array.isArray(value)) return value.map(item => deepRedact(item))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = deepRedact(v, k)
    return out
  }
  return value
}

/** Removes the original URL text query (stripUrlQueries handles only scheme://; this also covers mailto: etc.). */
function stripAnyQuery(text: string): string {
  const index = text.search(/[?#]/)
  return index >= 0 && !text.includes('[query removed]') ? `${text.slice(0, index)}?[query removed]` : text
}

export function buildReportModel(result: AnalysisResult, message: EmailMessage | undefined, options: ReportOptions): ReportModel {
  const base = {
    reportFormatVersion: REPORT_FORMAT_VERSION,
    generator: { name: 'MailTrace' as const, appVersion: options.appVersion, engineVersion: result.engineVersion },
    generatedAt: options.generatedAt ?? result.analysedAt,
    includesSensitiveData: options.includeSensitive,
    disclaimer: REPORT_DISCLAIMER,
  }
  if (options.includeSensitive) {
    return {
      ...base,
      privacy: 'This report contains unredacted message data (addresses, full URLs, subject, raw headers and body text). Handle and share it according to your organisation\'s data-protection rules.',
      analysis: result,
      message: message ? { rawHeaders: message.rawHeaders, bodyText: message.body.text, bodyHtml: message.body.html } : undefined,
    }
  }
  const copy = structuredClone(result)
  copy.overview.subject = copy.overview.subject === undefined ? undefined : OMITTED
  copy.source = { ...copy.source, filename: copy.source.filename ? OMITTED : undefined }
  for (const inspection of copy.headers) {
    if (inspection.key !== 'subject' && inspection.key !== 'thread-topic') continue
    for (const occurrence of inspection.occurrences) {
      occurrence.value = OMITTED
      occurrence.decoded = OMITTED
      occurrence.parsed = OMITTED
      occurrence.technicalDetails = []
    }
  }
  for (const url of copy.urls.urls) {
    url.original = stripAnyQuery(url.original)
    if (url.normalised) url.normalised = stripAnyQuery(url.normalised)
    for (const occurrence of url.occurrences) {
      if (occurrence.anchorText && /^\s*(?:[a-z][a-z0-9+.-]*:|www\.)\S*$/i.test(occurrence.anchorText)) occurrence.anchorText = stripAnyQuery(occurrence.anchorText.trim())
    }
  }
  return { ...base, privacy: REDACTION_NOTE, analysis: deepRedact(copy) as AnalysisResult }
}
