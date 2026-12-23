import { ConfidenceBadge, SeverityBadge } from '../../../components/Badges'
import { Callout } from '../../../components/Callout'
import type { SectionProps } from '../ResultsView'
import { TermText } from '../terms'

export function IdentitySection({ result }: SectionProps) {
  const { identity } = result
  return (
    <div className="stack">
      <p className="muted">
        An email carries several sender identities. They often differ for legitimate reasons (newsletter services, ticketing systems, forwarding),
        so differences are evidence to weigh — not proof of spoofing.
      </p>
      <section className="card" aria-labelledby="identity-table-heading">
        <h3 id="identity-table-heading"><TermText text="Sender identities" /></h3>
        <div className="table-wrap" role="region" aria-label="Sender identities" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">Display name</th>
                <th scope="col">Address</th>
                <th scope="col">Domain</th>
                <th scope="col"><TermText text="Organisational domain" /></th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {identity.fields.map((field, index) => (
                <tr key={`${field.field}-${index}`}>
                  <th scope="row">{field.field}</th>
                  <td className="break-all">{field.displayName || '—'}</td>
                  <td className="break-all mono small">{field.address || '—'}</td>
                  <td className="break-all">{field.domain || '—'}</td>
                  <td className="break-all">
                    {field.organizationalDomain || '—'}
                    {identity.authorDomain && field.organizationalDomain && field.domain && field.field !== 'From' && (
                      <span className="visually-hidden">
                        {field.organizationalDomain === result.authentication.alignment.authorOrganizationalDomain ? ' (same organisation as From)' : ' (different organisation from From)'}
                      </span>
                    )}
                  </td>
                  <td className="small"><TermText text={field.source} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="identity-issues-heading">
        <h3 id="identity-issues-heading">Identity observations</h3>
        {identity.issues.length === 0 ? (
          <p className="muted">No identity inconsistencies were detected.</p>
        ) : (
          <div className="stack stack--sm">
            {identity.issues.map(issue => (
              <article key={`${issue.ruleId}-${issue.title}`} className="card card--compact" aria-labelledby={`issue-${issue.ruleId}`}>
                <div className="cluster">
                  <SeverityBadge severity={issue.severity} />
                  <ConfidenceBadge confidence={issue.confidence} />
                  <span className="badge mono">{issue.ruleId}</span>
                </div>
                <h4 id={`issue-${issue.ruleId}`} style={{ marginTop: 'var(--space-2)' }}>
                  <TermText text={issue.title} />
                </h4>
                <p><TermText text={issue.description} /></p>
                <p className="small">
                  <strong>Why it matters:</strong> <TermText text={issue.significance} />
                </p>
                {issue.evidence.length > 0 && (
                  <ul className="evidence-list">
                    {issue.evidence.map(item => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
                {issue.legitimateExplanations.length > 0 && (
                  <Callout tone="neutral" title="Possible legitimate explanations">
                    <ul className="small">
                      {issue.legitimateExplanations.map(item => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </Callout>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
