import { useState } from 'react'
import { FileCode, FileJson, Printer } from 'lucide-react'
import { Callout } from '../../../components/Callout'
import { buildHtmlReport, buildJsonReport, REDACTION_NOTE } from '../../../core/reporting'
import { saveTextFile } from '../../../platform/platform'
import { useSettings } from '../../../app/settings/context'
import { APP_VERSION } from '../../../app/version'
import type { SectionProps } from '../ResultsView'

function baseName(result: SectionProps['result']): string {
  const stamp = result.analysedAt.replace(/[:.]/g, '-').replace(/-\d{3}Z$/, 'Z')
  return `mailtrace-report-${stamp}`
}

export function ExportSection({ result, message }: SectionProps) {
  const { settings } = useSettings()
  const [includeSensitive, setIncludeSensitive] = useState(settings.report.includeSensitive)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)

  const save = (kind: 'json' | 'html') => {
    try {
      const options = { includeSensitive, appVersion: APP_VERSION }
      if (kind === 'json') saveTextFile(`${baseName(result)}.json`, buildJsonReport(result, message, options), 'application/json;charset=utf-8')
      else saveTextFile(`${baseName(result)}.html`, buildHtmlReport(result, message, options), 'text/html;charset=utf-8')
      setError(null)
      setStatus(`${kind.toUpperCase()} report prepared${includeSensitive ? ' (including sensitive data)' : ' (sensitive data minimised)'}. Check your downloads.`)
    } catch (caught) {
      setStatus('')
      setError(`The report could not be created: ${caught instanceof Error ? caught.message : String(caught)}`)
    }
  }

  return (
    <div className="stack">
      <section className="card" aria-labelledby="export-heading">
        <h3 id="export-heading">Export a report</h3>
        <p>
          Reports are generated locally and saved to your device. They contain the analysis results, a disclaimer and the engine version. The
          HTML report is self-contained (no scripts or external resources).
        </p>
        <label className="checkbox">
          <input type="checkbox" checked={includeSensitive} onChange={event => setIncludeSensitive(event.target.checked)} aria-describedby="sensitive-hint" />
          Include sensitive data
        </label>
        <p id="sensitive-hint" className="field__hint">
          {includeSensitive
            ? 'The report will contain full email addresses, full URLs, the subject, raw headers and body text. Only share it with people allowed to see the original message.'
            : REDACTION_NOTE}
        </p>
        <div className="cluster" style={{ marginTop: 'var(--space-3)' }}>
          <button type="button" className="button button--primary" onClick={() => save('json')}>
            <FileJson size={16} aria-hidden="true" /> Download JSON report
          </button>
          <button type="button" className="button button--primary" onClick={() => save('html')}>
            <FileCode size={16} aria-hidden="true" /> Download HTML report
          </button>
        </div>
        <p role="status" aria-live="polite" className="small">
          {status}
        </p>
        {error && (
          <p role="alert" className="field__error">
            {error}
          </p>
        )}
      </section>
      <Callout tone="info" title="PDF">
        <p>
          <Printer size={14} aria-hidden="true" /> To create a PDF, open the downloaded HTML report in your browser and use Print → “Save as
          PDF”. You can also print this page directly; navigation and buttons are hidden in print.
        </p>
      </Callout>
    </div>
  )
}
