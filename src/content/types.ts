/**
 * Typed schemas for all locally embedded educational and training content.
 * Content is plain data: rendered as text by React (never as HTML).
 *
 * Inline text supports a small, safe markup subset rendered by RichText:
 *   `code`, **bold**, *emphasis*, [link text](https://absolute.url)
 */
import type { AnalyserSection, Assessment } from '../core/analysis/types'
import type { RuleId } from '../core/analysis/rules'

export type Difficulty = 'beginner' | 'intermediate' | 'advanced'
export type PathId = 'everyday' | 'foundations' | 'soc'

export interface Reference {
  title: string
  url: string
  publisher: string
  note?: string
}

export type ContentBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'subheading'; text: string }
  | { type: 'list'; ordered?: boolean; items: string[] }
  | {
      type: 'callout'
      tone: 'info' | 'tip' | 'warning' | 'standard' | 'simplification' | 'practice'
      title?: string
      text: string
    }
  | { type: 'code'; language?: string; caption?: string; code: string }
  | { type: 'table'; caption: string; headers: string[]; rows: string[][] }
  | {
      /** Accessible flow diagram rendered as an ordered sequence of boxes. */
      type: 'diagram'
      title: string
      description: string
      steps: { label: string; detail?: string }[]
    }
  | { type: 'example'; title: string; text: string; code?: string }

export interface QuizOption {
  id: string
  text: string
  correct: boolean
  /** Why this option is correct or incorrect. Required for every option. */
  explanation: string
}

export interface QuizQuestion {
  id: string
  question: string
  options: QuizOption[]
}

export interface AnalyserLink {
  label: string
  description: string
  section: AnalyserSection
  /** Must be an ID from SAMPLE_IDS when provided. */
  sampleId?: SampleId
}

export interface LessonSection {
  id: string
  title: string
  /** 'core' is shown by default; 'advanced' is progressively disclosed. */
  level: 'core' | 'advanced'
  blocks: ContentBlock[]
}

export interface Chapter {
  id: string
  pathId: PathId
  number: number
  title: string
  /** One-sentence description for listings and search. */
  summary: string
  audience: string
  difficulty: Difficulty
  estimatedMinutes: number
  introduction: string[]
  objectives: string[]
  prerequisites: string[]
  sections: LessonSection[]
  keyTerms: { term: string; definition: string; glossaryId?: string }[]
  misconceptions: { misconception: string; correction: string }[]
  exercise: {
    title: string
    scenario: string
    tasks: string[]
    solution: string[]
    analyserLink?: AnalyserLink
  }
  quiz: QuizQuestion[]
  summaryPoints: string[]
  references: Reference[]
  analyserLinks: AnalyserLink[]
}

export interface LearningPath {
  id: PathId
  title: string
  audience: string
  description: string
  difficulty: Difficulty
  chapters: Chapter[]
}

export type GlossaryCategory = 'email' | 'authentication' | 'networking' | 'security' | 'soc' | 'url'

export interface GlossaryEntry {
  id: string
  term: string
  aliases: string[]
  category: GlossaryCategory
  plain: string
  technical?: string
  example: string
  related: string[]
  lessons: { pathId: PathId; chapterId: string }[]
  references: Reference[]
}

// ---------------------------------------------------------------------------
// Synthetic samples and training scenarios
// ---------------------------------------------------------------------------

/** Canonical sample identifiers shared by lessons, laboratory, case studies and tests. */
export const SAMPLE_IDS = [
  'legitimate-corporate',
  'spoofed-bank',
  'reply-to-mismatch',
  'suspicious-return-path',
  'compromised-sender',
  'forwarded-spf',
  'mailing-list',
  'unicode-lookalike',
  'ip-url',
  'url-shortener',
  'displayed-link-mismatch',
  'bec-bank-change',
  'multi-hop-routing',
  'auth-misconfiguration',
  'suspicious-attachment',
  'malformed-headers',
  'incomplete-headers',
  'dkim-fail',
  'missing-received',
  'payroll-phish',
  'executive-impersonation',
  'm365-notification',
  'bulk-marketing',
  'dkim-verifiable',
] as const

export type SampleId = (typeof SAMPLE_IDS)[number]

export type SampleCategory =
  | 'legitimate' | 'suspicious' | 'phishing' | 'spoofing' | 'authentication-failures'
  | 'forwarding' | 'mailing-list' | 'routing-anomalies' | 'url-anomalies' | 'malformed'

export interface ExpectedAnalysis {
  /** Reported authentication results by protocol, e.g. { spf: 'pass' }. */
  reportedAuth?: Partial<Record<'spf' | 'dkim' | 'dmarc', string>>
  hopCount?: number
  /** Minimum number of distinct URLs extracted. */
  minUrls?: number
  /** Rule IDs that must produce findings. */
  findings: RuleId[]
  /** Rule IDs that must NOT produce findings (guards against false positives). */
  absentFindings: RuleId[]
  /** Acceptable overall assessments. */
  assessments: Assessment[]
}

export interface SampleEmail {
  id: SampleId
  name: string
  description: string
  difficulty: Difficulty
  category: SampleCategory
  fictional: true
  /** Complete synthetic RFC 5322 message (or header block for header-only samples). */
  raw: string
  headersOnly: boolean
  expected: ExpectedAnalysis
  explanation: string[]
}

export interface LabScenario {
  id: string
  number: number
  title: string
  difficulty: Difficulty
  objectives: string[]
  background: string
  sampleId: SampleId
  tasks: string[]
  indicators: string[]
  correctFindings: string[]
  interpretation: string[]
  commonMistakes: string[]
  recommendedSteps: string[]
  questions: QuizQuestion[]
}

export type IncidentPhase = 'triage' | 'investigation' | 'containment' | 'escalation' | 'reporting'

export interface CaseStudy {
  id: string
  title: string
  difficulty: Difficulty
  summary: string
  background: string
  initialAlert: { source: string; reportedBy: string; text: string }
  evidence: { label: string; description: string; sampleId?: SampleId }[]
  objectives: string[]
  steps: {
    title: string
    phase: IncidentPhase
    instructions: string
    analyserSection?: AnalyserSection
    question?: QuizQuestion
    analystNotes: string
  }[]
  findings: string[]
  falsePositives: string[]
  severity: { level: 'low' | 'medium' | 'high' | 'critical'; rationale: string }
  containment: string[]
  escalation: string[]
  mitre: { techniqueId: string; name: string; justification: string; confidence: 'low' | 'medium' | 'high' }[]
  finalReport: { summary: string; timeline: string[]; conclusion: string; actions: string[] }
}

export interface GuidedStep {
  id: string
  number: number
  title: string
  whatToInvestigate: string[]
  whyItMatters: string
  analyserSection: AnalyserSection
  examples: string[]
  question: QuizQuestion
}
