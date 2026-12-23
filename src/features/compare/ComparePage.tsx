import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, RotateCcw } from 'lucide-react'
import { Page } from '../../components/Page'
import { Callout } from '../../components/Callout'
import { ProgressIndicator } from '../../components/ProgressIndicator'
import { compareAnalyses, type ComparisonSide } from '../../core/comparison'
import type { ComparisonGroup, ComparisonResult, ComparisonStatus } from '../../core/analysis/types'
import { SAMPLES, getSample } from '../../content/sample-emails'
import { createAnalysisService } from '../../services/analysisService'
import type { AnalysisService } from '../../services/types'
import { useSettings } from '../../app/settings/context'
import { analysisOptionsFromSettings, limitsFromSettings } from '../../app/analysis/AnalysisProvider'
import { describeError, isAbortError } from '../../app/analysis/errors'
import { ACCEPTED_FILES } from '../analyser/InputPanel'

type SideMode = 'paste' | 'file' | 'sample'

interface SideInput {
  mode: SideMode
  text: string
  file: File | null
  sampleId: string
}

const EMPTY: SideInput = { mode: 'paste', text: '', file: null, sampleId: '' }

const GROUP_LABELS: Record<ComparisonGroup, string> = {
  identity: 'Identity',
  headers: 'Headers',
  routing: 'Routing',
  authentication: 'Authentication',
  urls: 'URLs',
  mime: 'MIME and attachments',
}

const STATUS_LABELS: Record<ComparisonStatus, string> = {
  identical: 'Same',
  different: 'Different',
  'only-left': 'Only in A',
  'only-right': 'Only in B',
  absent: 'Absent in both',
}

function SideEditor({ id, title, value, onChange, disabled }: { id: string; title: string; value: SideInput; onChange: (next: SideInput) => void; disabled: boolean }) {
  return (
    <fieldset className="card" disabled={disabled}>
      <legend className="legend-title">
        <h2 style={{ fontSize: '1.15rem', margin: 0 }}>{title}</h2>
      </legend>
      <div className="segmented" role="group" aria-label={`${title} input method`}>
        {(['paste', 'file', 'sample'] as const).map(mode => (
          <button key={mode} type="button" aria-pressed={value.mode === mode} onClick={() => onChange({ ...value, mode })}>
            {mode === 'paste' ? 'Paste' : mode === 'file' ? 'File' : 'Sample'}
          </button>
        ))}
      </div>
      <div style={{ marginTop: 'var(--space-3)' }}>
        {value.mode === 'paste' && (
          <div className="field">
            <label className="field__label" htmlFor={`${id}-text`}>
              Raw headers
            </label>
            <textarea id={`${id}-text`} className="textarea" spellCheck={false} value={value.text} onChange={event => onChange({ ...value, text: event.target.value })} />
          </div>
        )}
        {value.mode === 'file' && (
          <div className="field">
            <label className="field__label" htmlFor={`${id}-file`}>
              Email file
            </label>
            <input id={`${id}-file`} type="file" className="input" accept={ACCEPTED_FILES} onChange={event => onChange({ ...value, file: event.target.files?.[0] ?? null })} />
            <span className="field__hint">For mailbox files, the first message is compared.</span>
          </div>
        )}
        {value.mode === 'sample' && (
          <div className="field">
            <label className="field__label" htmlFor={`${id}-sample`}>
              Sample
            </label>
            <select id={`${id}-sample`} className="select" value={value.sampleId} onChange={event => onChange({ ...value, sampleId: event.target.value })}>
              <option value="">Choose a sample…</option>
              {SAMPLES.map(sample => (
                <option key={sample.id} value={sample.id}>
                  {sample.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </fieldset>
  )
}

function inputProblem(side: SideInput, title: string): string | null {
  if (side.mode === 'paste' && !side.text.trim()) return `${title}: paste the raw headers.`
  if (side.mode === 'file' && !side.file) return `${title}: choose a file.`
  if (side.mode === 'sample' && !getSample(side.sampleId)) return `${title}: choose a sample.`
  return null
}

export function ComparePage() {
  const { settings } = useSettings()
  const [left, setLeft] = useState<SideInput>({ ...EMPTY, mode: 'sample', sampleId: 'legitimate-corporate' })
  const [right, setRight] = useState<SideInput>({ ...EMPTY, mode: 'sample', sampleId: 'spoofed-bank' })
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [comparison, setComparison] = useState<ComparisonResult | null>(null)
  const [group, setGroup] = useState<ComparisonGroup | 'all'>('all')
  const [significantOnly, setSignificantOnly] = useState(false)
  const serviceRef = useRef<AnalysisService | null>(null)
  const controllerRef = useRef<AbortController | null>(null)

  useEffect(() => () => {
    controllerRef.current?.abort()
    serviceRef.current?.cancel()
  }, [])

  const analyseSide = async (side: SideInput, title: string, signal: AbortSignal): Promise<ComparisonSide> => {
    serviceRef.current ??= createAnalysisService()
    const service = serviceRef.current
    const limits = limitsFromSettings(settings)
    let label = title
    let outcome
    if (side.mode === 'file' && side.file) {
      label = side.file.name
      outcome = await service.parseFile(side.file, limits, { signal })
    } else if (side.mode === 'sample') {
      const sample = getSample(side.sampleId)
      if (!sample) throw new Error(`${title}: unknown sample.`)
      label = sample.name
      outcome = await service.parseText(sample.raw, sample.name, limits, { signal })
    } else {
      outcome = await service.parseText(side.text, title, limits, { signal })
    }
    const message = outcome.messages[0]
    if (!message) throw new Error(`${title} could not be parsed: ${outcome.errors[0]?.message ?? 'no message found'}.`)
    const result = await service.analyse(message, analysisOptionsFromSettings(settings), { signal })
    return { label, message, result }
  }

  const run = async () => {
    const problem = inputProblem(left, 'Email A') ?? inputProblem(right, 'Email B')
    if (problem) {
      setError(problem)
      return
    }
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setRunning(true)
    setError(null)
    setComparison(null)
    try {
      const a = await analyseSide(left, 'Email A', controller.signal)
      const b = await analyseSide(right, 'Email B', controller.signal)
      setComparison(compareAnalyses(a, b))
    } catch (caught) {
      if (!isAbortError(caught)) setError(describeError(caught, 'analyse').message)
    } finally {
      if (controllerRef.current === controller) setRunning(false)
    }
  }

  const cancel = () => {
    controllerRef.current?.abort()
    setRunning(false)
  }

  const rows = comparison?.rows.filter(row => (group === 'all' || row.group === group) && (!significantOnly || row.significant)) ?? []

  return (
    <Page
      title="Header comparison"
      eyebrow="Phishing Analyser"
      breadcrumbs={[{ label: 'Phishing Analyser', to: '/analyser' }, { label: 'Header comparison' }]}
      lead="Compare a known-good email with a suspicious one from the same sender. Differences are evidence to consider, never a verdict on their own."
    >
      <div className="stack">
        <div className="grid grid--2">
          <SideEditor id="compare-a" title="Email A (for example, known good)" value={left} onChange={setLeft} disabled={running} />
          <SideEditor id="compare-b" title="Email B (for example, suspicious)" value={right} onChange={setRight} disabled={running} />
        </div>
        <div className="cluster">
          <button type="button" className="button button--primary" disabled={running} onClick={() => void run()}>
            <ArrowLeftRight size={16} aria-hidden="true" /> Compare
          </button>
          {running && (
            <button type="button" className="button button--secondary" onClick={cancel}>
              Cancel
            </button>
          )}
          {comparison && !running && (
            <button type="button" className="button button--secondary" onClick={() => setComparison(null)}>
              <RotateCcw size={16} aria-hidden="true" /> Clear result
            </button>
          )}
        </div>
        {running && <ProgressIndicator label="Analysing both emails…" />}
        {error && (
          <p role="alert" className="field__error">
            {error}
          </p>
        )}
        {comparison && (
          <section aria-labelledby="comparison-heading" className="stack">
            <h2 id="comparison-heading">Comparison</h2>
            {comparison.summary.length > 0 && (
              <Callout tone="info" title="Summary">
                <ul>
                  {comparison.summary.map(line => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </Callout>
            )}
            <div className="toolbar">
              <div className="field">
                <label className="field__label" htmlFor="compare-group">
                  Group
                </label>
                <select id="compare-group" className="select" value={group} onChange={event => setGroup(event.target.value as ComparisonGroup | 'all')}>
                  <option value="all">All groups</option>
                  {(Object.keys(GROUP_LABELS) as ComparisonGroup[]).map(key => (
                    <option key={key} value={key}>
                      {GROUP_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
              <label className="checkbox">
                <input type="checkbox" checked={significantOnly} onChange={event => setSignificantOnly(event.target.checked)} /> Significant differences only
              </label>
            </div>
            <p className="small muted" role="status" aria-live="polite">
              {rows.length} rows shown
            </p>
            <div className="table-wrap" role="region" aria-label="Comparison table" tabIndex={0}>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">A: {comparison.leftLabel}</th>
                    <th scope="col">B: {comparison.rightLabel}</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => (
                    <tr key={`${row.group}-${row.field}`} data-significant={row.significant}>
                      <th scope="row">
                        {row.field}
                        <div className="small muted">{GROUP_LABELS[row.group]}</div>
                      </th>
                      <td className="break-all small">{row.left ?? <span className="muted">—</span>}</td>
                      <td className="break-all small">{row.right ?? <span className="muted">—</span>}</td>
                      <td>
                        <span className={`badge ${row.status === 'identical' || row.status === 'absent' ? '' : row.significant ? 'badge--warning' : 'badge--info'}`}>
                          {STATUS_LABELS[row.status]}
                        </span>
                        {row.significant && <span className="visually-hidden"> (significant)</span>}
                        {row.note && <div className="small">{row.note}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </Page>
  )
}
