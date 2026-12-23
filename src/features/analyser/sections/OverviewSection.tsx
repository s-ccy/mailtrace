import { Link } from 'react-router-dom'
import { CircleDashed } from 'lucide-react'
import { SEVERITY_LABELS, SEVERITY_ORDER, SeverityBadge } from '../../../components/Badges'
import { Callout } from '../../../components/Callout'
import { ASSESSMENT_LABELS, FORMAT_LABELS, formatDateValue } from '../labels'
import type { SectionProps } from '../ResultsView'
import { TermText } from '../terms'

export function OverviewSection({ result, onNavigate }: SectionProps) {
  const { summary, overview, missingChecks } = result
  const topFindings = [...result.findings]
    .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
    .filter(finding => finding.severity !== 'informational')
    .slice(0, 5)

  return (
    <div className="stack">
      <section className="card assessment" data-assessment={summary.assessment} aria-labelledby="summary-heading">
        <p className="kicker">Investigation summary</p>
        <h3 id="summary-heading">{ASSESSMENT_LABELS[summary.assessment]}</h3>
        <p style={{ fontWeight: 600 }}><TermText text={summary.headline} /></p>
        {summary.explanation.length > 0 && (
          <ul>
            {summary.explanation.map(line => (
              <li key={line}><TermText text={line} /></li>
            ))}
          </ul>
        )}
        <div className="severity-counts" aria-label="Findings by severity" role="group">
          {SEVERITY_ORDER.map(severity => (
            <div key={severity} className="severity-count">
              <div className="stat__value">{summary.counts[severity]}</div>
              <div className="stat__label">{SEVERITY_LABELS[severity]}</div>
            </div>
          ))}
        </div>
        <p className="small" style={{ marginTop: 'var(--space-3)' }}>
          <strong>Indicator score:</strong> {summary.score.value} / {summary.score.max}.{' '}
          <span className="muted">{summary.score.method}</span>{' '}
          <Link to="/help#scoring">How the score is calculated</Link>
        </p>
        <Callout tone="neutral" title="What this does and does not mean">
          <p>
            This is a summary of technical indicators, not a verdict. A clean result does not prove an email is safe, and indicators do not prove
            it is malicious.
          </p>
          {summary.uncertainty.length > 0 && (
            <ul className="small">
              {summary.uncertainty.map(line => (
                <li key={line}><TermText text={line} /></li>
              ))}
            </ul>
          )}
        </Callout>
      </section>

      <div className="split split--even">
        <section className="card" aria-labelledby="key-fields-heading">
          <h3 id="key-fields-heading">Key fields</h3>
          <dl className="dl">
            <dt>Subject</dt>
            <dd className="break-all">{overview.subject ?? <span className="muted">Not present</span>}</dd>
            <dt>From</dt>
            <dd className="break-all">{overview.from ?? <span className="muted">Not present</span>}</dd>
            <dt>To</dt>
            <dd className="break-all">{overview.to ?? <span className="muted">Not present</span>}</dd>
            <dt>Date</dt>
            <dd>{formatDateValue(overview.date)}</dd>
            <dt><TermText text="Message-ID" /></dt>
            <dd className="break-all mono small">{overview.messageId ?? <span className="muted">Not present</span>}</dd>
            <dt>Format</dt>
            <dd><TermText text={FORMAT_LABELS[overview.format]} /></dd>
            <dt><TermText text="Headers" /></dt>
            <dd>{overview.headerCount}</dd>
            <dt><TermText text="Received hops" /></dt>
            <dd>{overview.hopCount}</dd>
            <dt><TermText text="URLs" /></dt>
            <dd>{overview.urlCount}</dd>
            <dt><TermText text="Attachments" /></dt>
            <dd>{overview.attachmentCount}</dd>
            <dt>Body</dt>
            <dd>{overview.bodyAvailable ? 'Available (shown as text only)' : 'Not available — headers only'}</dd>
          </dl>
        </section>

        <section className="card" aria-labelledby="top-findings-heading">
          <h3 id="top-findings-heading">Most important findings</h3>
          {topFindings.length === 0 ? (
            <p className="muted">No findings above informational severity.</p>
          ) : (
            <ul className="plain-list">
              {topFindings.map(finding => (
                <li key={finding.id}>
                  <SeverityBadge severity={finding.severity} /> <TermText text={finding.title} />
                </li>
              ))}
            </ul>
          )}
          {onNavigate && (
            <button type="button" className="button button--secondary button--small" style={{ marginTop: 'var(--space-3)' }} onClick={() => onNavigate('findings')}>
              View all {result.findings.length} findings
            </button>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="missing-heading">
        <h3 id="missing-heading">Checks that could not be performed</h3>
        {missingChecks.length === 0 ? (
          <p className="muted">All checks MailTrace performs offline could be attempted.</p>
        ) : (
          <ul className="check-list">
            {missingChecks.map(check => (
              <li key={check.check}>
                <CircleDashed size={16} aria-hidden="true" />
                <div>
                  <strong><TermText text={check.check} /></strong>
                  <div className="small">
                    <span className="muted">Why: </span>
                    <TermText text={check.reason} />
                  </div>
                  <div className="small">
                    <span className="muted">Impact: </span>
                    <TermText text={check.impact} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {result.parsingWarnings.length > 0 && (
        <Callout tone="warning" title="Parsing warnings">
          <ul className="small">
            {result.parsingWarnings.map(warning => (
              <li key={warning}><TermText text={warning} /></li>
            ))}
          </ul>
        </Callout>
      )}
    </div>
  )
}
