import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { Callout } from '../../../components/Callout'
import { CopyButton } from '../../../components/CopyButton'
import type { ReceivedHop } from '../../../core/analysis/types'
import { formatDuration } from '../../../utils/format'
import { useAnalysis } from '../../../app/analysis/context'
import { useSettings } from '../../../app/settings/context'
import { TRUST_LABELS, formatDateValue } from '../labels'
import type { SectionProps } from '../ResultsView'
import { TermText } from '../terms'

const NODE_W = 340
const NODE_H = 50
const GAP = 70
const PAD = 20

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function hopLabel(hop: ReceivedHop): string {
  return `Hop ${hop.hopNumber}: ${hop.fromHost ?? hop.fromIp?.ip ?? 'unknown sender'} → ${hop.byHost ?? 'unknown receiver'}`
}

function delayText(seconds: number | undefined): string {
  if (seconds === undefined) return ''
  return formatDuration(seconds)
}

interface DiagramProps {
  hops: ReceivedHop[]
  selected?: number
  onSelect: (hopNumber: number) => void
}

/** Visual route (oldest at the top). Each hop is focusable; the text list below is the equivalent for screen readers. */
export function RouteDiagram({ hops, selected, onSelect }: DiagramProps) {
  const titleId = useId()
  const nodes = hops.length + 1
  const height = PAD * 2 + nodes * NODE_H + (nodes - 1) * GAP
  const width = NODE_W + PAD * 2 + 160
  const x = PAD
  const nodeY = (index: number) => PAD + index * (NODE_H + GAP)
  const firstTrusted = hops.findIndex(hop => hop.trust === 'trusted')
  const origin = hops[0]
  const originLabel = origin ? origin.fromHost ?? origin.helo ?? origin.fromIp?.ip ?? 'Unknown origin' : 'Unknown origin'

  const onKey = (event: KeyboardEvent<SVGGElement>, hopNumber: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(hopNumber)
    }
  }

  return (
    <div className="route-diagram">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={titleId}>
        <title id={titleId}>Route diagram: {hops.length} hops, oldest at the top. Select a hop to see its details.</title>
        <defs>
          <marker id="route-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--diagram-edge)" />
          </marker>
        </defs>
        <g className="route-node" data-trust="unknown" aria-hidden="true" style={{ cursor: 'default' }}>
          <rect x={x} y={nodeY(0)} width={NODE_W} height={NODE_H} rx={8} />
          <text x={x + 12} y={nodeY(0) + 20}>{truncate(originLabel, 44)}</text>
          <text x={x + 12} y={nodeY(0) + 38} className="route-node__sub">
            {truncate(`Claimed origin${origin?.fromIp ? ` · ${origin.fromIp.ip} (${origin.fromIp.classification})` : ''}`, 52)}
          </text>
        </g>
        {hops.map((hop, index) => {
          const top = nodeY(index) + NODE_H
          const bottom = nodeY(index + 1)
          const y = nodeY(index + 1)
          const isSelected = selected === hop.hopNumber
          return (
            <g key={hop.hopNumber}>
              <line className="route-edge" x1={x + NODE_W / 2} y1={top} x2={x + NODE_W / 2} y2={bottom - 2} markerEnd="url(#route-arrow)" />
              <text className="route-edge-label" x={x + NODE_W / 2 + 10} y={top + GAP / 2 + 4}>
                {`Hop ${hop.hopNumber}${hop.delaySeconds !== undefined ? ` · +${delayText(hop.delaySeconds)}` : ''}${hop.tls ? ' · TLS' : ''}`}
              </text>
              {index === firstTrusted && (
                <>
                  <line className="route-boundary" x1={x - 10} x2={width - PAD} y1={top + GAP / 2 - 12} y2={top + GAP / 2 - 12} />
                  <text className="route-boundary-label" x={x + NODE_W + 12} y={top + GAP / 2 - 18}>
                    Trust boundary
                  </text>
                </>
              )}
              <g
                className="route-node"
                data-trust={hop.trust}
                data-selected={isSelected}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`${hopLabel(hop)}. ${TRUST_LABELS[hop.trust]}. ${hop.warnings.length} warnings.`}
                onClick={() => onSelect(hop.hopNumber)}
                onKeyDown={event => onKey(event, hop.hopNumber)}
              >
                <rect x={x} y={y} width={NODE_W} height={NODE_H} rx={8} />
                <text x={x + 12} y={y + 20}>{truncate(hop.byHost ?? 'Unknown receiving host', 44)}</text>
                <text x={x + 12} y={y + 38} className="route-node__sub">
                  {truncate(`Received hop ${hop.hopNumber} · ${TRUST_LABELS[hop.trust]}${hop.warnings.length ? ` · ${hop.warnings.length} warning(s)` : ''}`, 52)}
                </text>
              </g>
            </g>
          )
        })}
      </svg>
      <div className="legend" aria-hidden="true">
        <span>
          <span className="legend__swatch legend__swatch--trusted" />
          Trusted (inside your trust boundary)
        </span>
        <span>
          <span className="legend__swatch legend__swatch--untrusted" />
          Untrusted (could be forged)
        </span>
        <span>
          <span className="legend__swatch" />
          Unknown
        </span>
      </div>
    </div>
  )
}

function HopDetails({ hop }: { hop: ReceivedHop }) {
  return (
    <section className="card" aria-labelledby="hop-detail-heading" aria-live="polite">
      <div className="cluster cluster--between">
        <h4 id="hop-detail-heading">Hop {hop.hopNumber} details</h4>
        <CopyButton text={hop.raw} label="raw Received header" small />
      </div>
      <dl className="dl small">
        <dt>From (claimed)</dt>
        <dd className="break-all">{hop.fromHost ?? '—'}</dd>
        <dt><TermText text="HELO/EHLO" /></dt>
        <dd className="break-all">{hop.helo ?? '—'}</dd>
        <dt><TermText text="Reverse DNS (as reported)" /></dt>
        <dd className="break-all">{hop.reverseDns ?? '—'}</dd>
        <dt><TermText text="Sending IP" /></dt>
        <dd>{hop.fromIp ? (
          <>{hop.fromIp.ip} (IPv{hop.fromIp.version}, {hop.fromIp.classification === 'private'
            ? <TermText text="private address" />
            : hop.fromIp.classification})</>
        ) : '—'}</dd>
        <dt>Received by</dt>
        <dd className="break-all">{hop.byHost ?? '—'}{hop.byIp ? ` (${hop.byIp.ip})` : ''}</dd>
        <dt>Protocol</dt>
        <dd>{hop.protocol ?? '—'}</dd>
        <dt><TermText text="TLS" /></dt>
        <dd>{hop.tls ?? 'Not stated'}</dd>
        <dt>ID / for</dt>
        <dd className="break-all">{[hop.id, hop.for].filter(Boolean).join(' / ') || '—'}</dd>
        <dt>Timestamp</dt>
        <dd>{formatDateValue(hop.timestamp)}</dd>
        <dt>Delay from previous hop</dt>
        <dd>{hop.delaySeconds !== undefined ? delayText(hop.delaySeconds) : '—'}</dd>
        <dt>Trust</dt>
        <dd>{TRUST_LABELS[hop.trust]}</dd>
        <dt>Parse confidence</dt>
        <dd>{hop.confidence}</dd>
        <dt>Header position</dt>
        <dd>{hop.headerIndex + 1} from the top</dd>
      </dl>
      {hop.warnings.length > 0 && (
        <ul className="small">
          {hop.warnings.map(warning => (
            <li key={warning}><TermText text={warning} /></li>
          ))}
        </ul>
      )}
      <p className="kv__label">Raw Received header</p>
      <pre className="pre-wrap">{hop.raw}</pre>
    </section>
  )
}

export function RoutingSection({ result }: SectionProps) {
  const { routing } = result
  const { setTrustedTopHops, session, isBusy, view, updateView } = useAnalysis()
  const { settings } = useSettings()
  const order = view.routingOrder
  const selected = view.selectedHop ?? routing.hops[0]?.hopNumber
  const effectiveTop = session.trustedTopHops ?? settings.trustBoundary.trustedTopHops
  const [topHops, setTopHops] = useState(String(effectiveTop))
  useEffect(() => setTopHops(String(effectiveTop)), [effectiveTop])
  const ordered = order === 'chronological' ? routing.hops : [...routing.hops].sort((a, b) => a.headerIndex - b.headerIndex)
  const selectedHop = routing.hops.find(hop => hop.hopNumber === selected)
  const maxTop = Math.max(routing.hops.length, 0)

  const applyTop = () => {
    const value = Number.parseInt(topHops, 10)
    if (!Number.isFinite(value) || value < 0 || value > Math.max(maxTop, 20)) return
    void setTrustedTopHops(value)
  }

  return (
    <div className="stack">
      <Callout tone="info" title="This is not the complete physical path">
        <p>
          <TermText text="Received headers record what each server claims about where it got the message from. Only headers added by servers you trust are reliable; anything below the trust boundary can be forged by the sender. Some servers do not add Received headers at all." />
        </p>
      </Callout>

      {routing.hops.length === 0 ? (
        <p><TermText text="No Received headers were found, so no route can be reconstructed." /></p>
      ) : (
        <>
          <section className="card" aria-labelledby="trust-heading">
            <h3 id="trust-heading"><TermText text="Trust boundary" /></h3>
            <p className="small"><TermText text={routing.trustBoundary.explanation} /></p>
            <div className="toolbar">
              <div className="field">
                <label className="field__label" htmlFor="trusted-top-hops">
                  Trusted top hops (this analysis only)
                </label>
                <span className="field__hint" id="trusted-top-hops-hint">
                  <TermText text="How many of the topmost Received headers were added by your own mail servers. Default comes from Settings." />
                </span>
                <input
                  id="trusted-top-hops"
                  className="input input--number"
                  type="number"
                  min={0}
                  max={Math.max(maxTop, 20)}
                  value={topHops}
                  aria-describedby="trusted-top-hops-hint"
                  onChange={event => setTopHops(event.target.value)}
                />
              </div>
              <button type="button" className="button button--secondary" disabled={isBusy || topHops === String(effectiveTop)} onClick={applyTop}>
                Re-run analysis
              </button>
            </div>
            {routing.originatingHop && (
              <p className="small">
                <strong>Likely entry point:</strong> hop {routing.originatingHop.hopNumber}
                {routing.originatingHop.host ? ` (${routing.originatingHop.host}` : ' ('}
                {routing.originatingHop.ip ? `${routing.originatingHop.host ? ', ' : ''}${routing.originatingHop.ip.ip}` : ''}) — {routing.originatingHop.explanation}{' '}
                <span className="muted">(confidence: {routing.originatingHop.confidence})</span>
              </p>
            )}
            {routing.totalTransitSeconds !== undefined && (
              <p className="small">
                <strong>Total transit time (claimed):</strong> {delayText(routing.totalTransitSeconds)}
              </p>
            )}
          </section>

          <div className="split split--even">
            <div>
              <h3>Route diagram</h3>
              <p className="small"><TermText text="Learn about Received hops, the trust boundary and TLS." /></p>
              <RouteDiagram hops={routing.hops} selected={selected} onSelect={selectedHop => updateView({ selectedHop })} />
            </div>
            <div>{selectedHop ? <HopDetails hop={selectedHop} /> : <p className="muted">Select a hop to see its details.</p>}</div>
          </div>

          <section aria-labelledby="hop-table-heading">
            <div className="cluster cluster--between">
              <h3 id="hop-table-heading"><TermText text="Received hops" /></h3>
              <div className="segmented" role="group" aria-label="Hop order">
                <button type="button" aria-pressed={order === 'chronological'} onClick={() => updateView({ routingOrder: 'chronological' })}>
                  Chronological (oldest first)
                </button>
                <button type="button" aria-pressed={order === 'original'} onClick={() => updateView({ routingOrder: 'original' })}>
                  Original header order
                </button>
              </div>
            </div>
            <div className="table-wrap" role="region" aria-label="Received hops" tabIndex={0}>
              <table className="table">
                <caption className="visually-hidden">
                  Received hops in {order === 'chronological' ? 'chronological order, oldest first' : 'original header order, newest first'}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Hop</th>
                    <th scope="col">From</th>
                    <th scope="col">By</th>
                    <th scope="col">Time</th>
                    <th scope="col">Delay</th>
                    <th scope="col">Trust</th>
                    <th scope="col">Warnings</th>
                  </tr>
                </thead>
                <tbody>
                  {ordered.map(hop => (
                    <tr key={hop.hopNumber} data-selected={hop.hopNumber === selected}>
                      <td>
                        <button type="button" className="button button--ghost button--small" aria-pressed={hop.hopNumber === selected} onClick={() => updateView({ selectedHop: hop.hopNumber })}>
                          {hop.hopNumber}
                          <span className="visually-hidden"> — show details</span>
                        </button>
                      </td>
                      <td className="break-all small">
                        {hop.fromHost ?? '—'}
                        {hop.fromIp && <div className="mono">{hop.fromIp.ip}</div>}
                      </td>
                      <td className="break-all small">{hop.byHost ?? '—'}</td>
                      <td className="small">{formatDateValue(hop.timestamp)}</td>
                      <td className="small">{hop.delaySeconds !== undefined ? delayText(hop.delaySeconds) : '—'}</td>
                      <td>
                        <span className={`badge ${hop.trust === 'trusted' ? 'badge--success' : hop.trust === 'untrusted' ? 'badge--warning' : ''}`}>
                          {TRUST_LABELS[hop.trust]}
                        </span>
                      </td>
                      <td className="small">{hop.warnings.length ? hop.warnings.join(' ') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card" aria-labelledby="route-text-heading">
            <h3 id="route-text-heading">Route as text</h3>
            <p><TermText text={routing.textDescription} /></p>
            <ol>
              {routing.hops.map(hop => (
                <li key={hop.hopNumber}>
                  {hopLabel(hop)} — {formatDateValue(hop.timestamp)}
                  {hop.delaySeconds !== undefined ? `, ${delayText(hop.delaySeconds)} after the previous hop` : ''}. {TRUST_LABELS[hop.trust]}.
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      {routing.warnings.length > 0 && (
        <Callout tone="warning" title="Routing warnings">
          <ul>
            {routing.warnings.map((warning, index) => (
              <li key={`${warning.code}-${index}`}>
                <TermText text={warning.message} />
                {warning.hopNumbers.length > 0 && <span className="muted small"> (hop {warning.hopNumbers.join(', ')})</span>}
              </li>
            ))}
          </ul>
        </Callout>
      )}

      {routing.relatedHeaders && routing.relatedHeaders.length > 0 && (
        <section className="card" aria-labelledby="related-heading">
          <h3 id="related-heading">Related client and forwarding headers</h3>
          <ul className="plain-list">
            {routing.relatedHeaders.map(header => (
              <li key={`${header.name}-${header.value}`}>
                <span className="mono">{header.name}</span>: <span className="break-all">{header.value}</span>
                <div className="small muted">{header.note}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {routing.limitations && routing.limitations.length > 0 && (
        <section aria-labelledby="routing-limits-heading">
          <h3 id="routing-limits-heading">Limitations</h3>
          <ul className="small">
            {routing.limitations.map(limit => (
              <li key={limit}><TermText text={limit} /></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
