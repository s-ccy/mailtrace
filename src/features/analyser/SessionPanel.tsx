import { useMemo } from 'react'
import { Ban, CircleCheck, Folder, RotateCcw, Search } from 'lucide-react'
import { useAnalysis } from '../../app/analysis/context'
import type { ContainerEntry, ParseOutcome } from '../../core/email/parsers/types'
import { Callout } from '../../components/Callout'
import { ProgressIndicator } from '../../components/ProgressIndicator'
import { FORMAT_LABELS, formatBytes } from './labels'
import { TermText } from './terms'

const STATUS_TEXT = {
  idle: 'Waiting for input',
  parsing: 'Parsing…',
  selecting: 'Parsed — choose a message',
  analysing: 'Analysing…',
  verifying: 'Verifying online…',
  done: 'Analysis complete',
  error: 'Failed',
} as const

const OUTCOME_STATUS = { success: 'Parsed successfully', partial: 'Partially parsed', failed: 'Parsing failed' } as const

export function SessionPanel() {
  const { session, cancel, reset, isBusy } = useAnalysis()
  const { input, outcome, status, progress, error } = session
  if (!input) return null
  const warnings = outcome ? [...outcome.warnings, ...outcome.errors] : []

  return (
    <section className="card" aria-labelledby="session-heading">
      <div className="card__header">
        <h2 id="session-heading">{input.kind === 'file' ? 'Imported file' : input.kind === 'sample' ? 'Sample email' : 'Pasted input'}</h2>
        <div className="cluster no-print">
          {isBusy && status !== 'verifying' && (
            <button type="button" className="button button--secondary" onClick={cancel}>
              <Ban size={16} aria-hidden="true" /> Cancel
            </button>
          )}
          <button type="button" className="button button--danger" onClick={reset}>
            <RotateCcw size={16} aria-hidden="true" /> Reset analysis
          </button>
        </div>
      </div>
      <dl className="dl">
        <dt>Name</dt>
        <dd className="break-all">
          {input.name}
          {input.kind === 'sample' && <span className="badge badge--accent" style={{ marginLeft: 8 }}>Fictional sample</span>}
        </dd>
        <dt>Size</dt>
        <dd>{formatBytes(input.size)}</dd>
        <dt>Detected format</dt>
        <dd>
          {outcome ? (
            <>
              <TermText text={FORMAT_LABELS[outcome.format]} />{' '}
              <span className="muted small">
                ({outcome.detection.confidence} confidence: <TermText text={outcome.detection.reason} />)
              </span>
            </>
          ) : (
            'Not yet determined'
          )}
        </dd>
        <dt>Status</dt>
        <dd>
          <span className="cluster" style={{ display: 'inline-flex' }}>
            {status === 'done' && <CircleCheck size={16} aria-hidden="true" color="var(--success)" />}
            {STATUS_TEXT[status]}
            {outcome && status !== 'parsing' && <span className="muted small">({OUTCOME_STATUS[outcome.status]})</span>}
          </span>
        </dd>
        {outcome && (
          <>
            <dt>Messages found</dt>
            <dd>
              {outcome.entries.length > 1 ? (
                <>
                  {outcome.entries.length} listed
                  {outcome.entries.some(entry => entry.status !== 'ok') && (
                    <span className="muted small"> ({outcome.entries.filter(entry => entry.status !== 'ok').length} unreadable or skipped)</span>
                  )}
                </>
              ) : (
                outcome.messages.length
              )}
            </dd>
            {outcome.extractedFields.length > 0 && (
              <>
                <dt>Fields extracted</dt>
                <dd className="small">{outcome.extractedFields.join(', ')}</dd>
              </>
            )}
          </>
        )}
      </dl>

      {(status === 'parsing' || status === 'analysing' || status === 'verifying') && (
        <div style={{ marginTop: 'var(--space-4)' }}>
          <ProgressIndicator
            label={STATUS_TEXT[status]}
            stage={progress?.stage}
            processed={progress?.processed}
            total={progress?.total}
          />
        </div>
      )}

      {outcome && outcome.limitsReached.length > 0 && (
        <Callout tone="warning" title="A processing limit was reached — results may be incomplete" className="lesson-block">
          <ul>
            {outcome.limitsReached.map(limit => (
              <li key={limit.limit}>{limit.message}</li>
            ))}
          </ul>
          <p className="small">You can raise some limits in Settings, or export the specific message you need as .eml.</p>
        </Callout>
      )}

      {warnings.length > 0 && (
        <details style={{ marginTop: 'var(--space-3)' }}>
          <summary>
            {warnings.length} parsing {warnings.length === 1 ? 'notice' : 'notices'}
          </summary>
          <ul className="small">
            {warnings.map((warning, index) => (
              <li key={`${warning.code}-${index}`}>
                <span className={`badge ${warning.severity === 'error' ? 'badge--danger' : warning.severity === 'warning' ? 'badge--warning' : ''}`}>
                  {warning.severity}
                </span>{' '}
                <TermText text={warning.message} /> <span className="muted mono">({warning.code})</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {session.notice && (
        <p className="small" role="status" style={{ marginTop: 'var(--space-3)' }}>
          {session.notice}
        </p>
      )}

      {status === 'error' && error && (
        <div role="alert" style={{ marginTop: 'var(--space-4)' }}>
          <Callout tone="danger" title={error.title}>
            <p>{error.message}</p>
            <p className="small" style={{ marginBottom: 'var(--space-1)' }}>
              <strong>What you can do:</strong>
            </p>
            <ul className="small">
              {error.recovery.map(step => (
                <li key={step}>{step}</li>
              ))}
            </ul>
            <button type="button" className="button button--secondary button--small" onClick={reset}>
              <RotateCcw size={14} aria-hidden="true" /> Start again
            </button>
          </Callout>
        </div>
      )}
    </section>
  )
}

const PAGE_SIZE = 25

function entryMatches(entry: ContainerEntry, query: string): boolean {
  if (!query) return true
  const haystack = [entry.subject, entry.from, entry.date, entry.folderPath, entry.error].filter(Boolean).join(' ').toLowerCase()
  return haystack.includes(query.toLowerCase())
}

/** Message picker for multi-message containers (MBOX/PST/OST). */
export function ContainerPicker({ outcome }: { outcome: ParseOutcome }) {
  const { selectEntry, session, isBusy, view, updateView } = useAnalysis()
  const { containerQuery: query, containerFolder: folder, containerPage: page } = view
  const folders = useMemo(() => {
    const set = new Set(outcome.folders ?? [])
    for (const entry of outcome.entries) if (entry.folderPath) set.add(entry.folderPath)
    return [...set].sort()
  }, [outcome])
  const entries = outcome.entries
  const filtered = entries.filter(entry => entryMatches(entry, query) && (!folder || entry.folderPath === folder))
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)

  return (
    <section className="card" aria-labelledby="picker-heading">
      <h2 id="picker-heading">Choose a message to analyse</h2>
      <p className="muted">
        This {FORMAT_LABELS[outcome.format]} contains {entries.length} {entries.length === 1 ? 'entry' : 'entries'}. Select one message to
        analyse. Only one message is analysed at a time.
      </p>
      <div className="toolbar">
        <div className="field field--grow">
          <label className="field__label" htmlFor="picker-search">
            Search subject, sender, date or folder
          </label>
          <div className="search-input">
            <Search size={16} aria-hidden="true" />
            <input id="picker-search" className="input" type="search" value={query} onChange={event => updateView({ containerQuery: event.target.value, containerPage: 0 })} />
          </div>
        </div>
        {folders.length > 0 && (
          <div className="field">
            <label className="field__label" htmlFor="picker-folder">
              Folder
            </label>
            <select id="picker-folder" className="select" value={folder} onChange={event => updateView({ containerFolder: event.target.value, containerPage: 0 })}>
              <option value="">All folders</option>
              {folders.map(path => (
                <option key={path} value={path}>
                  {path}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <p className="small muted" role="status" aria-live="polite">
        {filtered.length} matching {filtered.length === 1 ? 'entry' : 'entries'}
      </p>
      <div className="table-wrap" role="region" aria-label="Messages in container" tabIndex={0}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">#</th>
              {folders.length > 0 && <th scope="col">Folder</th>}
              <th scope="col">Subject</th>
              <th scope="col">From</th>
              <th scope="col">Date</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(entry => {
              const selected = entry.position === session.selectedEntry
              return (
                <tr key={entry.position} data-selected={selected}>
                  <td>{entry.position + 1}</td>
                  {folders.length > 0 && (
                    <td className="small">
                      <Folder size={13} aria-hidden="true" /> {entry.folderPath ?? '—'}
                    </td>
                  )}
                  <td className="break-all">{entry.subject || <span className="muted">(no subject)</span>}</td>
                  <td className="break-all small">{entry.from || '—'}</td>
                  <td className="small">{entry.date || '—'}</td>
                  <td>
                    {entry.status === 'ok' ? (
                      <button
                        type="button"
                        className={`button button--small ${selected ? 'button--primary' : 'button--secondary'}`}
                        disabled={isBusy}
                        aria-pressed={selected}
                        onClick={() => void selectEntry(entry.position)}
                      >
                        {selected ? 'Selected' : 'Analyse'}
                        <span className="visually-hidden"> message {entry.position + 1}</span>
                      </button>
                    ) : (
                      <span className="badge badge--warning" title={entry.error}>
                        {entry.status === 'skipped' ? 'Skipped' : 'Unparseable'}
                      </span>
                    )}
                    {entry.error && <div className="small muted">{entry.error}</div>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="pagination" aria-label="Message list pages">
          <button type="button" className="button button--secondary button--small" disabled={current === 0} onClick={() => updateView({ containerPage: current - 1 })}>
            Previous
          </button>
          <span className="small">
            Page {current + 1} of {pages}
          </span>
          <button type="button" className="button button--secondary button--small" disabled={current >= pages - 1} onClick={() => updateView({ containerPage: current + 1 })}>
            Next
          </button>
        </nav>
      )}
    </section>
  )
}
