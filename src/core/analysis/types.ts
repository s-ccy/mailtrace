import type { AttachmentMetadata, DateValue, EmailFormat, SourceInfo } from '../email/models/email'
import type { DnsQueryLog } from '../dns/types'
import type { RuleId } from './rules'

export type Severity = 'informational' | 'low' | 'medium' | 'high' | 'critical'
export type Confidence = 'low' | 'medium' | 'high'

export const ANALYSER_SECTIONS = [
  'overview', 'headers', 'routing', 'authentication', 'identity', 'urls', 'findings', 'raw',
] as const
export type AnalyserSection = (typeof ANALYSER_SECTIONS)[number]

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface TrustBoundary {
  /**
   * Number of topmost Received headers added by infrastructure the user trusts
   * (e.g. their own mail servers). 0 means no hop is treated as trusted.
   */
  trustedTopHops: number
  /** Hostname suffixes considered trusted receiving infrastructure (e.g. "mx.example.net"). */
  trustedHostSuffixes: string[]
  /** authserv-id values whose Authentication-Results the user trusts. */
  trustedAuthservIds: string[]
}

export const DEFAULT_TRUST_BOUNDARY: TrustBoundary = {
  trustedTopHops: 0,
  trustedHostSuffixes: [],
  trustedAuthservIds: [],
}

export interface AnalysisOptions {
  trustBoundary: TrustBoundary
  maxUrls: number
  /** Reference time for future-date checks (ISO). Defaults to now. */
  now?: string
}

// ---------------------------------------------------------------------------
// Header inspection
// ---------------------------------------------------------------------------

export interface HeaderOccurrence {
  index: number
  raw: string
  value: string
  decoded: string
  /** Parsed, human-readable representation (e.g. list of addresses). */
  parsed: string
  anomalies: string[]
  technicalDetails: { label: string; value: string }[]
}

export interface HeaderInspection {
  key: string
  name: string
  present: boolean
  occurrences: HeaderOccurrence[]
  purpose: string
  investigationRelevance: string
  anomalies: string[]
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

export type IpClassification =
  | 'public' | 'private' | 'loopback' | 'link-local' | 'shared' | 'documentation'
  | 'multicast' | 'reserved' | 'unspecified' | 'unique-local' | 'invalid'

export interface IpInfo {
  ip: string
  version: 4 | 6
  classification: IpClassification
}

export type HopTrust = 'trusted' | 'untrusted' | 'unknown'

export interface ReceivedHop {
  /** Position in original header order (0 = topmost, newest). */
  headerIndex: number
  /** Chronological hop number (1 = oldest). */
  hopNumber: number
  raw: string
  fromHost?: string
  /** HELO/EHLO name when distinguishable. */
  helo?: string
  /** Reverse-DNS name reported by the receiving server. */
  reverseDns?: string
  fromIp?: IpInfo
  byHost?: string
  byIp?: IpInfo
  protocol?: string
  tls?: string
  id?: string
  for?: string
  timestamp?: DateValue
  /** Seconds since the previous chronological hop, when both timestamps are valid. */
  delaySeconds?: number
  confidence: Confidence
  trust: HopTrust
  warnings: string[]
}

export interface RoutingWarning {
  code:
    | 'no-received' | 'unparseable-hop' | 'timestamp-order' | 'large-delay' | 'future-timestamp'
    | 'private-ip' | 'hostname-mismatch' | 'missing-timestamp' | 'unexpected-pattern'
  message: string
  hopNumbers: number[]
}

export interface RoutingAnalysis {
  /** Chronological order: oldest first. */
  hops: ReceivedHop[]
  trustBoundary: TrustBoundary & { explanation: string }
  warnings: RoutingWarning[]
  totalTransitSeconds?: number
  /** Accessible textual description of the reconstructed route. */
  textDescription: string
  /** Best estimate of the hop where the message entered trusted/receiving infrastructure. */
  originatingHop?: OriginatingHop
  /** Fixed limitations of Received-header analysis (always populated by the engine). */
  limitations?: string[]
  /** Informational client/forwarding headers such as X-Originating-IP. */
  relatedHeaders?: RelatedRoutingHeader[]
}

export interface OriginatingHop {
  hopNumber: number
  host?: string
  ip?: IpInfo
  basis: 'trust-boundary' | 'heuristic'
  confidence: Confidence
  explanation: string
}

export interface RelatedRoutingHeader {
  name: string
  value: string
  ips: IpInfo[]
  note: string
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

export type AuthProtocol = 'spf' | 'dkim' | 'dmarc' | 'arc'
export type AuthSourceType = 'reported' | 'independently-verified' | 'inferred' | 'unavailable'

/** Mandatory provenance metadata for every authentication result (spec 7.1). */
export interface AuthProvenance {
  sourceType: AuthSourceType
  /** Original header text the result came from, when applicable. */
  sourceHeader?: string
  sourceHeaderName?: string
  authservId?: string
  /** Whether the reporting system is inside the user's configured trust boundary. */
  reporterTrust: HopTrust
  evaluatedDomain?: string
  evaluatedIdentity?: string
  result: string
  confidence: Confidence
  limitations: string[]
  evidence: string[]
  /** True when DNS-over-HTTPS was used. */
  online: boolean
  resolver?: string
  verifiedAt?: string
}

export interface AuthResultEntry extends AuthProvenance {
  id: string
  protocol: AuthProtocol
  /** Method properties such as smtp.mailfrom, header.d, header.from. */
  properties: Record<string, string>
  reason?: string
  explanation: string
  recommendedSteps: string[]
}

export interface DkimSignatureInfo {
  raw: string
  headerIndex: number
  tags: Record<string, string>
  version?: string
  algorithm?: string
  domain?: string
  selector?: string
  headerCanonicalisation: 'simple' | 'relaxed'
  bodyCanonicalisation: 'simple' | 'relaxed'
  signedHeaders: string[]
  identity?: string
  bodyHash?: string
  signature?: string
  bodyLength?: number
  timestamp?: number
  expiration?: number
  queryMethods?: string
  problems: string[]
}

export type AlignmentMode = 'relaxed' | 'strict'

export interface AlignmentCheck {
  identifier: 'spf' | 'dkim'
  domain?: string
  /** Basis of the underlying pass/fail used for alignment. */
  basis: AuthSourceType
  authenticated: boolean | null
  relaxed: boolean | null
  strict: boolean | null
}

export interface DmarcAlignment {
  authorDomain?: string
  authorOrganizationalDomain?: string
  organizationalDomainMethod: 'psl-approximation' | 'dns-tree-walk' | 'unavailable'
  checks: AlignmentCheck[]
  /** Whether any authenticated identifier is aligned (relaxed), null when undeterminable. */
  anyAligned: boolean | null
  explanation: string
  limitations: string[]
}

export interface DmarcPolicy {
  /** Domain where the record was found. */
  recordDomain: string
  record: string
  tags: Record<string, string>
  policy?: string
  subdomainPolicy?: string
  nonExistentPolicy?: string
  adkim: AlignmentMode
  aspf: AlignmentMode
  /** RFC 9989 `t=` testing flag. */
  testing: boolean
  psd?: string
  problems: string[]
}

export interface IndependentVerification {
  performedAt: string
  resolver: string
  spf?: AuthResultEntry
  dkim: AuthResultEntry[]
  dmarc?: AuthResultEntry
  policy?: DmarcPolicy
  organizationalDomain?: { domain: string; method: 'dns-tree-walk' }
  /** Names and types queried; never contains message content. */
  queries: DnsQueryLog[]
  errors: string[]
  /** Explanation of the SPF client IP/identity chosen and why. */
  spfInputs?: { ip?: string; mailFrom?: string; helo?: string; derivation: string }
}

export interface AuthenticationAnalysis {
  spf: AuthResultEntry[]
  dkim: AuthResultEntry[]
  dmarc: AuthResultEntry[]
  arc: AuthResultEntry[]
  dkimSignatures: DkimSignatureInfo[]
  alignment: DmarcAlignment
  policy?: DmarcPolicy
  verification?: IndependentVerification
  /** General notes such as "Authentication-Results is a claim, not proof". */
  notes: string[]
  /** Which reported results MailTrace relies on for findings and alignment, and why. */
  primary?: { entryIds: string[]; authservId?: string; headerIndex?: number; explanation: string }
}

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

export type IdentityFieldName =
  | 'From' | 'Sender' | 'Reply-To' | 'Return-Path' | 'SPF identity' | 'DKIM signing domain' | 'DMARC author domain'

export interface IdentityField {
  field: IdentityFieldName
  raw?: string
  displayName?: string
  address?: string
  domain?: string
  organizationalDomain?: string
  source: string
}

export interface IdentityIssue {
  ruleId: RuleId
  title: string
  description: string
  significance: string
  confidence: Confidence
  severity: Severity
  evidence: string[]
  legitimateExplanations: string[]
}

export interface IdentityAnalysis {
  fields: IdentityField[]
  issues: IdentityIssue[]
  authorDomain?: string
}

// ---------------------------------------------------------------------------
// URLs and attachments
// ---------------------------------------------------------------------------

export interface Indicator {
  ruleId: RuleId
  label: string
  severity: Severity
  explanation: string
}

export interface UrlOccurrence {
  source: 'text-body' | 'html-href' | 'html-text' | 'header'
  headerName?: string
  anchorText?: string
  /** HTML element the URL came from (e.g. `a`, `img`, `form`); referenced resources are never loaded. */
  element?: string
}

export interface ConfusableCharacter {
  character: string
  codePoint: string
  resembles: string
}

export interface AnalysedUrl {
  id: string
  original: string
  normalised?: string
  scheme: string
  hostname?: string
  unicodeHostname?: string
  asciiHostname?: string
  registrableDomain?: string
  publicSuffix?: string
  port?: string
  ip?: IpInfo
  punycode: boolean
  internationalised: boolean
  confusables: ConfusableCharacter[]
  shortener?: string
  hasUserInfo: boolean
  anchorMismatch?: { displayed: string; actual: string }
  occurrences: UrlOccurrence[]
  indicators: Indicator[]
  explanation: string
  parseError?: string
}

export interface UrlAnalysis {
  urls: AnalysedUrl[]
  totalOccurrences: number
  limitReached: boolean
  sourcesScanned: string[]
}

export interface AttachmentAnalysis {
  attachment: AttachmentMetadata
  extension?: string
  indicators: Indicator[]
}

// ---------------------------------------------------------------------------
// Findings, MITRE, summary
// ---------------------------------------------------------------------------

export type FindingKind =
  | 'suspicious-indicator' | 'authentication-failure' | 'cryptographic-result'
  | 'potentially-malicious' | 'inconclusive' | 'informational'

export type FindingCategory =
  | 'parsing' | 'headers' | 'routing' | 'authentication' | 'identity' | 'urls' | 'attachments'

export interface Finding {
  id: string
  ruleId: RuleId
  title: string
  severity: Severity
  kind: FindingKind
  category: FindingCategory
  description: string
  evidence: string[]
  whyItMatters: string
  confidence: Confidence
  limitations: string[]
  recommendedAction: string
  section: AnalyserSection
}

export interface MitreMapping {
  techniqueId: string
  name: string
  url: string
  reason: string
  evidence: string[]
  confidence: Confidence
  caveat: string
}

export type Assessment =
  | 'insufficient-evidence' | 'no-significant-indicators' | 'some-indicators' | 'suspicious' | 'highly-suspicious'

export interface InvestigationSummary {
  assessment: Assessment
  headline: string
  explanation: string[]
  uncertainty: string[]
  counts: Record<Severity, number>
  /** Deterministic, documented score; see docs/reference/known-limitations.md. */
  score: { value: number; max: number; method: string }
}

export interface MissingCheck {
  check: string
  reason: string
  impact: string
}

export interface EmailOverview {
  subject?: string
  from?: string
  to?: string
  date?: DateValue
  messageId?: string
  format: EmailFormat
  headerCount: number
  hopCount: number
  urlCount: number
  attachmentCount: number
  bodyAvailable: boolean
  rawBodyAvailable: boolean
}

export interface AnalysisResult {
  engineVersion: string
  analysedAt: string
  messageId: string
  source: SourceInfo
  overview: EmailOverview
  headers: HeaderInspection[]
  routing: RoutingAnalysis
  authentication: AuthenticationAnalysis
  identity: IdentityAnalysis
  urls: UrlAnalysis
  attachments: AttachmentAnalysis[]
  findings: Finding[]
  mitre: MitreMapping[]
  summary: InvestigationSummary
  missingChecks: MissingCheck[]
  parsingWarnings: string[]
}

// ---------------------------------------------------------------------------
// Comparison
// ---------------------------------------------------------------------------

export type ComparisonStatus = 'identical' | 'different' | 'only-left' | 'only-right' | 'absent'
export type ComparisonGroup = 'identity' | 'headers' | 'routing' | 'authentication' | 'urls' | 'mime'

export interface ComparisonRow {
  field: string
  group: ComparisonGroup
  left?: string
  right?: string
  status: ComparisonStatus
  /** Explanation when the change may be security-relevant; never a verdict. */
  note?: string
  significant: boolean
}

export interface ComparisonResult {
  leftLabel: string
  rightLabel: string
  rows: ComparisonRow[]
  summary: string[]
}
