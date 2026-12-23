import { createContext, useContext } from 'react'
import type { AnalyserSection, AnalysisResult, FindingCategory, Severity } from '../../core/analysis/types'
import type { DnsResolver } from '../../core/dns/types'
import type { EmailMessage } from '../../core/email/models/email'
import type { ParseOutcome, ParseProgress } from '../../core/email/parsers/types'

export type AnalysisStatus = 'idle' | 'parsing' | 'selecting' | 'analysing' | 'verifying' | 'done' | 'error'
export type AnalysisInputMode = 'file' | 'paste'
export type AnalysisResultTab = AnalyserSection | 'export'

export interface AnalysisViewState {
  headerQuery: string
  headerShowAll: boolean
  headerAnomaliesOnly: boolean
  routingOrder: 'chronological' | 'original'
  selectedHop?: number
  findingsSeverity: Severity | 'all'
  findingsCategory: FindingCategory | 'all'
  urlQuery: string
  urlsOnlyIndicators: boolean
  rawWrap: boolean
  containerQuery: string
  containerFolder: string
  containerPage: number
}

export interface AnalysisInput {
  kind: 'file' | 'paste' | 'sample'
  name: string
  size?: number
  /** MIME type reported by the browser; informational only, never trusted for detection. */
  reportedType?: string
  sampleId?: string
}

export interface AnalysisError {
  title: string
  message: string
  code?: string
  recovery: string[]
}

export interface AnalysisSession {
  status: AnalysisStatus
  input?: AnalysisInput
  outcome?: ParseOutcome
  /** Index into outcome.messages of the message being analysed. */
  messageIndex?: number
  /** Container entry position of the message being analysed or selected. */
  selectedEntry?: number
  message?: EmailMessage
  result?: AnalysisResult
  progress?: ParseProgress
  error?: AnalysisError
  /** Non-fatal notices, e.g. verification problems or cancellations. */
  notice?: string
  /** Session-only override of the configured number of trusted top hops. */
  trustedTopHops?: number
  verificationError?: string
}

export interface AnalysisContextValue {
  session: AnalysisSession
  inputMode: AnalysisInputMode
  setInputMode: (mode: AnalysisInputMode) => void
  resultTab: AnalysisResultTab
  setResultTab: (tab: AnalysisResultTab) => void
  view: AnalysisViewState
  updateView: (change: Partial<AnalysisViewState>) => void
  /** Draft text in the paste box; kept in memory so it survives tab and page switches. */
  pasteText: string
  setPasteText: (text: string) => void
  analyseFile: (file: File) => Promise<void>
  analyseText: (text: string, label: string, sampleId?: string) => Promise<void>
  /** Containers (MBOX/PST/OST): parse and analyse the entry at this position. */
  selectEntry: (position: number) => Promise<void>
  setTrustedTopHops: (value: number) => Promise<void>
  verifyOnline: (resolver: DnsResolver) => Promise<void>
  cancel: () => void
  reset: () => void
  isBusy: boolean
}

export const AnalysisContext = createContext<AnalysisContextValue | null>(null)

export function useAnalysis(): AnalysisContextValue {
  const value = useContext(AnalysisContext)
  if (!value) throw new Error('useAnalysis must be used inside <AnalysisProvider>')
  return value
}
