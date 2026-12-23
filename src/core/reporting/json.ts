import type { EmailMessage } from '../email/models/email'
import type { AnalysisResult } from '../analysis/types'
import { buildReportModel } from './model'
import type { ReportOptions } from './model'

/** Machine-readable JSON report; by default sensitive data is minimised (see REDACTION_NOTE). */
export function buildJsonReport(result: AnalysisResult, message: EmailMessage | undefined, options: ReportOptions): string {
  return JSON.stringify(buildReportModel(result, message, options), null, 2)
}
