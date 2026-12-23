import { ConfidenceBadge, SEVERITY_LABELS, SEVERITY_ORDER, SeverityBadge } from '../../../components/Badges'
import { Callout } from '../../../components/Callout'
import { ExternalLink } from '../../../components/ExternalLink'
import type { Finding, FindingCategory, Severity } from '../../../core/analysis/types'
import { MITRE_CAVEAT } from '../../../core/mitre'
import { CATEGORY_LABELS, KIND_LABELS, SECTION_LABELS } from '../labels'
import type { SectionProps } from '../ResultsView'
import { TermText } from '../terms'
import { useAnalysis } from '../../../app/analysis/context'

function FindingCard({ finding, onNavigate }: { finding: Finding; onNavigate?: SectionProps['onNavigate'] }) {
  return (
    <article className="card card--compact" aria-labelledby={`finding-${finding.id}`}>
      <div className="cluster">
        <SeverityBadge severity={finding.severity} />
        <span className="badge">{KIND_LABELS[finding.kind]}</span>
        <ConfidenceBadge confidence={finding.confidence} />
        <span className="badge mono" title="Rule ID">
          {finding.ruleId}
        </span>
      </div>
      <h4 id={`finding-${finding.id}`} style={{ marginTop: 'var(--space-2)' }}>
        <TermText text={finding.title} />
      </h4>
      <p><TermText text={finding.description} /></p>
      {finding.evidence.length > 0 && (
        <>
          <p className="kv__label">Evidence</p>
          <ul className="evidence-list">
            {finding.evidence.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
      <p className="small">
        <strong>Why it matters:</strong> <TermText text={finding.whyItMatters} />
      </p>
      {finding.limitations.length > 0 && (
        <p className="small">
          <strong>Limitations:</strong> <TermText text={finding.limitations.join(' ')} />
        </p>
      )}
      <p className="small">
        <strong>Recommended action:</strong> <TermText text={finding.recommendedAction} />
      </p>
      {onNavigate && finding.section !== 'findings' && (
        <button type="button" className="button button--ghost button--small" onClick={() => onNavigate(finding.section)}>
          Open {SECTION_LABELS[finding.section]} section
        </button>
      )}
    </article>
  )
}

export function FindingsSection({ result, onNavigate }: SectionProps) {
  const { view, updateView } = useAnalysis()
  const severity = view.findingsSeverity
  const category = view.findingsCategory
  const categories = [...new Set(result.findings.map(f => f.category))]
  const filtered = result.findings.filter(f => (severity === 'all' || f.severity === severity) && (category === 'all' || f.category === category))

  return (
    <div className="stack">
      <p className="muted">
        Each finding is produced by a documented rule. Severity describes how much attention an indicator deserves, not how certain it is that
        the email is malicious.
      </p>
      <div className="toolbar">
        <div className="field">
          <label className="field__label" htmlFor="finding-severity">
            Severity
          </label>
          <select id="finding-severity" className="select" value={severity} onChange={event => updateView({ findingsSeverity: event.target.value as Severity | 'all' })}>
            <option value="all">All severities</option>
            {SEVERITY_ORDER.map(level => (
              <option key={level} value={level}>
                {SEVERITY_LABELS[level]} ({result.summary.counts[level]})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="finding-category">
            Category
          </label>
          <select id="finding-category" className="select" value={category} onChange={event => updateView({ findingsCategory: event.target.value as FindingCategory | 'all' })}>
            <option value="all">All categories</option>
            {categories.map(value => (
              <option key={value} value={value}>
                {CATEGORY_LABELS[value]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="small muted" role="status" aria-live="polite">
        Showing {filtered.length} of {result.findings.length} findings
      </p>
      {result.findings.length === 0 && <p>No findings were produced.</p>}
      {SEVERITY_ORDER.map(level => {
        const group = filtered.filter(f => f.severity === level)
        if (group.length === 0) return null
        return (
          <section key={level} aria-labelledby={`findings-${level}`}>
            <h3 id={`findings-${level}`}>
              {SEVERITY_LABELS[level]} ({group.length})
            </h3>
            <div className="stack stack--sm">
              {group.map(finding => (
                <FindingCard key={finding.id} finding={finding} onNavigate={onNavigate} />
              ))}
            </div>
          </section>
        )
      })}

      <section className="card" aria-labelledby="mitre-heading">
        <h3 id="mitre-heading"><TermText text="MITRE ATT&CK" /> mapping</h3>
        <Callout tone="neutral">{MITRE_CAVEAT}</Callout>
        {result.mitre.length === 0 ? (
          <p className="muted">No technique mapping was suggested for these findings.</p>
        ) : (
          <ul className="plain-list" style={{ marginTop: 'var(--space-3)' }}>
            {result.mitre.map(mapping => (
              <li key={mapping.techniqueId} className="card card--compact">
                <div className="cluster">
                  <span className="badge badge--accent mono">{mapping.techniqueId}</span>
                  <strong>{mapping.name}</strong>
                  <ConfidenceBadge confidence={mapping.confidence} />
                </div>
                <p className="small" style={{ marginTop: 'var(--space-2)' }}>
                  <strong>Justification:</strong> {mapping.reason}
                </p>
                {mapping.evidence.length > 0 && (
                  <ul className="evidence-list">
                    {mapping.evidence.map(item => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
                <p className="small muted">{mapping.caveat}</p>
                <ExternalLink href={mapping.url}>View {mapping.techniqueId} on attack.mitre.org</ExternalLink>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
