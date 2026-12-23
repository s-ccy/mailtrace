/**
 * UI-facing analysis service contract and typed worker protocol.
 * Heavy parsing and analysis run in a Web Worker; cancellation terminates the worker.
 */
import type { AnalysisOptions, AnalysisResult, IndependentVerification } from '../core/analysis/types'
import type { EmailMessage } from '../core/email/models/email'
import type { ParseOutcome, ParseProgress, ResourceLimits } from '../core/email/parsers/types'
import type { DnsResolver } from '../core/dns/types'

export type WorkerRequest =
  | { type: 'parse-file'; requestId: string; file: Blob; filename: string; limits: ResourceLimits; entryPosition?: number }
  | { type: 'parse-text'; requestId: string; text: string; label: string; limits: ResourceLimits }
  | { type: 'analyse'; requestId: string; message: EmailMessage; options: AnalysisOptions }

export type WorkerResponse =
  | { type: 'progress'; requestId: string; progress: ParseProgress }
  | { type: 'parsed'; requestId: string; outcome: ParseOutcome }
  | { type: 'analysed'; requestId: string; result: AnalysisResult }
  | { type: 'error'; requestId: string; code: string; message: string }

export interface ServiceCallOptions {
  onProgress?: (progress: ParseProgress) => void
  signal?: AbortSignal
  /** parseFile on a container (MBOX/PST/OST): entry position to parse fully (default 0). */
  entryPosition?: number
}

export interface AnalysisService {
  /** Parse an imported file; format detected from content, not extension. */
  parseFile(file: File, limits: ResourceLimits, options?: ServiceCallOptions): Promise<ParseOutcome>
  /** Parse pasted raw headers or a full raw message. */
  parseText(text: string, label: string, limits: ResourceLimits, options?: ServiceCallOptions): Promise<ParseOutcome>
  analyse(message: EmailMessage, options: AnalysisOptions, call?: ServiceCallOptions): Promise<AnalysisResult>
  /** Opt-in online verification; sends only DNS names to the resolver. */
  verifyOnline(
    message: EmailMessage,
    result: AnalysisResult,
    resolver: DnsResolver,
    signal?: AbortSignal,
  ): Promise<{ verification: IndependentVerification; result: AnalysisResult }>
  /** Cancel all in-flight work (terminates the worker). */
  cancel(): void
}
