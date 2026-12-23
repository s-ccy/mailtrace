import { CircleCheck, CircleDashed, CircleQuestionMark, CircleX, Info, OctagonAlert, ShieldCheck, TriangleExclamationPoint } from 'lucide-react'
import type { AuthSourceType, Confidence, Severity } from '../core/analysis/types'
import type { Difficulty } from '../content/types'

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  informational: 'Informational',
}

export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'informational']

const SEVERITY_ICONS = {
  critical: OctagonAlert,
  high: TriangleExclamationPoint,
  medium: TriangleExclamationPoint,
  low: Info,
  informational: Info,
} as const

export function SeverityBadge({ severity }: { severity: Severity }) {
  const Icon = SEVERITY_ICONS[severity]
  return (
    <span className={`badge badge--sev-${severity}`}>
      <Icon size={13} aria-hidden="true" />
      <span className="visually-hidden">Severity: </span>
      {SEVERITY_LABELS[severity]}
    </span>
  )
}

export const PROVENANCE_LABELS: Record<AuthSourceType, string> = {
  reported: 'Reported',
  'independently-verified': 'Independently verified',
  inferred: 'Inferred',
  unavailable: 'Unavailable',
}

export const PROVENANCE_DESCRIPTIONS: Record<AuthSourceType, string> = {
  reported: 'Asserted by a receiving mail server in a header. MailTrace has not checked it; trust depends on who added the header.',
  'independently-verified': 'Checked by MailTrace itself using DNS data retrieved on your explicit request.',
  inferred: 'Derived by MailTrace from incomplete evidence; treat as an indication, not a verified result.',
  unavailable: 'No evidence was available, so this result could not be determined.',
}

const PROVENANCE_STYLE: Record<AuthSourceType, string> = {
  reported: 'badge--info',
  'independently-verified': 'badge--success',
  inferred: 'badge--warning',
  unavailable: '',
}

const PROVENANCE_ICONS = {
  reported: Info,
  'independently-verified': ShieldCheck,
  inferred: CircleQuestionMark,
  unavailable: CircleDashed,
} as const

export function ProvenanceBadge({ source }: { source: AuthSourceType }) {
  const Icon = PROVENANCE_ICONS[source]
  return (
    <span className={`badge ${PROVENANCE_STYLE[source]}`} title={PROVENANCE_DESCRIPTIONS[source]}>
      <Icon size={13} aria-hidden="true" />
      <span className="visually-hidden">Source: </span>
      {PROVENANCE_LABELS[source]}
    </span>
  )
}

/** Text is always shown, so meaning never depends on colour alone. */
export function AuthResultBadge({ result }: { result: string }) {
  const value = result.toLowerCase()
  let style = ''
  let Icon = CircleDashed
  if (value === 'pass') {
    style = 'badge--success'
    Icon = CircleCheck
  } else if (value === 'fail' || value === 'permerror') {
    style = 'badge--danger'
    Icon = CircleX
  } else if (value === 'softfail' || value === 'temperror' || value === 'policy') {
    style = 'badge--warning'
    Icon = TriangleExclamationPoint
  }
  return (
    <span className={`badge ${style}`}>
      <Icon size={13} aria-hidden="true" />
      <span className="visually-hidden">Result: </span>
      {result || 'unknown'}
    </span>
  )
}

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return <span className="badge">Confidence: {confidence}</span>
}

const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
}

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const style = difficulty === 'beginner' ? 'badge--success' : difficulty === 'intermediate' ? 'badge--info' : 'badge--accent'
  return (
    <span className={`badge ${style}`}>
      <span className="visually-hidden">Difficulty: </span>
      {DIFFICULTY_LABELS[difficulty]}
    </span>
  )
}
