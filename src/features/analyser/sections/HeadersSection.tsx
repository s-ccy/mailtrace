import { useMemo } from 'react'
import { Search } from 'lucide-react'
import { Disclosure } from '../../../components/Disclosure'
import { CopyButton } from '../../../components/CopyButton'
import type { HeaderInspection } from '../../../core/analysis/types'
import type { SectionProps } from '../ResultsView'
import { TermText, termHref } from '../terms'
import { useAnalysis } from '../../../app/analysis/context'

function matches(header: HeaderInspection, query: string): boolean {
  if (!query) return true
  const q = query.toLowerCase()
  return header.name.toLowerCase().includes(q) || header.occurrences.some(o => o.decoded.toLowerCase().includes(q) || o.raw.toLowerCase().includes(q))
}

export function HeadersSection({ result, message }: SectionProps) {
  const { view, updateView } = useAnalysis()
  const { headerQuery: query, headerShowAll: showAll, headerAnomaliesOnly: anomaliesOnly } = view
  const inspected = useMemo(() => new Set(result.headers.map(h => h.key)), [result.headers])
  const others = message.headers.filter(header => !inspected.has(header.key))
  const visible = result.headers.filter(
    header =>
      (showAll || header.present) &&
      matches(header, query) &&
      (!anomaliesOnly || header.anomalies.length > 0 || header.occurrences.some(o => o.anomalies.length > 0)),
  )
  const visibleOthers = showAll && !anomaliesOnly ? others.filter(h => !query || h.name.toLowerCase().includes(query.toLowerCase()) || h.decoded.toLowerCase().includes(query.toLowerCase())) : []

  return (
    <div className="stack">
      <p className="muted">
        <TermText text="Each important header is explained: its raw form, decoded and parsed values, what it is for and why it matters for an investigation. Any header can be forged by the sender unless it was added by a system you trust." />
      </p>
      <div className="toolbar">
        <div className="field field--grow">
          <label className="field__label" htmlFor="header-search">
            Filter headers
          </label>
          <div className="search-input">
            <Search size={16} aria-hidden="true" />
            <input id="header-search" className="input" type="search" value={query} onChange={event => updateView({ headerQuery: event.target.value })} />
          </div>
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={showAll} onChange={event => updateView({ headerShowAll: event.target.checked })} /> Show absent and other headers
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={anomaliesOnly} onChange={event => updateView({ headerAnomaliesOnly: event.target.checked })} /> Only headers with anomalies
        </label>
      </div>
      <p className="small muted" role="status" aria-live="polite">
        Showing {visible.length + visibleOthers.length} headers.
      </p>
      {visible.map(header => {
        const anomalyCount = header.anomalies.length + header.occurrences.reduce((n, o) => n + o.anomalies.length, 0)
        return (
          <div key={header.key} className="card card--compact">
            <Disclosure
              headingLevel={3}
              summary={
                <span className="cluster">
                  <span className="mono">{header.name}</span>
                  {!header.present && <span className="badge">Absent</span>}
                  {header.occurrences.length > 1 && <span className="badge badge--info">{header.occurrences.length} occurrences</span>}
                  {anomalyCount > 0 && <span className="badge badge--warning">{anomalyCount} {anomalyCount === 1 ? 'anomaly' : 'anomalies'}</span>}
                </span>
              }
            >
              <div className="stack stack--sm">
                {termHref(header.name) && <p className="small">Learn about: <TermText text={header.name} /></p>}
                <div className="kv">
                  <span className="kv__label">Purpose</span>
                  <span className="kv__value"><TermText text={header.purpose} /></span>
                </div>
                <div className="kv">
                  <span className="kv__label">Why it matters</span>
                  <span className="kv__value"><TermText text={header.investigationRelevance} /></span>
                </div>
                {header.anomalies.length > 0 && (
                  <ul className="small">
                    {header.anomalies.map(anomaly => (
                      <li key={anomaly}><TermText text={anomaly} /></li>
                    ))}
                  </ul>
                )}
                {!header.present && <p className="small muted">This header is not present in the message.</p>}
                {header.occurrences.map((occurrence, index) => (
                  <div key={occurrence.index} className="card card--compact" style={{ background: 'var(--surface-2)' }}>
                    <div className="cluster cluster--between">
                      <strong className="small">
                        Occurrence {index + 1} (header position {occurrence.index + 1})
                      </strong>
                      <CopyButton text={occurrence.raw} label={`raw ${header.name} header`} small />
                    </div>
                    <p className="kv__label" style={{ marginTop: 'var(--space-2)' }}>Raw</p>
                    <pre className="pre-wrap">{occurrence.raw}</pre>
                    {occurrence.decoded !== occurrence.value && (
                      <>
                        <p className="kv__label">Decoded</p>
                        <pre className="pre-wrap">{occurrence.decoded}</pre>
                      </>
                    )}
                    {occurrence.parsed && occurrence.parsed !== occurrence.decoded && (
                      <>
                        <p className="kv__label">Parsed</p>
                        <pre className="pre-wrap">{occurrence.parsed}</pre>
                      </>
                    )}
                    {occurrence.anomalies.length > 0 && (
                      <>
                        <p className="kv__label">Anomalies</p>
                        <ul className="small">
                          {occurrence.anomalies.map(anomaly => (
                            <li key={anomaly}><TermText text={anomaly} /></li>
                          ))}
                        </ul>
                      </>
                    )}
                    {occurrence.technicalDetails.length > 0 && (
                      <>
                        <p className="kv__label">Technical details</p>
                        <dl className="dl small">
                          {occurrence.technicalDetails.map(detail => (
                            <div key={detail.label} style={{ display: 'contents' }}>
                              <dt>{detail.label}</dt>
                              <dd className="break-all">{detail.value}</dd>
                            </div>
                          ))}
                        </dl>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </Disclosure>
          </div>
        )
      })}
      {visibleOthers.length > 0 && (
        <section className="card" aria-labelledby="other-headers-heading">
          <h3 id="other-headers-heading">Other headers</h3>
          <p className="small muted">Headers without a specific explanation in MailTrace. Values are shown as text.</p>
          <div className="table-wrap" role="region" aria-label="Other headers" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Name</th>
                  <th scope="col">Decoded value</th>
                </tr>
              </thead>
              <tbody>
                {visibleOthers.map(header => (
                  <tr key={header.index}>
                    <td>{header.index + 1}</td>
                    <td className="mono small">{header.name}</td>
                    <td className="break-all small">{header.decoded}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {visible.length === 0 && visibleOthers.length === 0 && <p className="muted">No headers match the current filter.</p>}
    </div>
  )
}
