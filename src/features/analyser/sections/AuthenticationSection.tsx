import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Globe, ShieldCheck } from 'lucide-react'
import { AuthResultBadge, ConfidenceBadge, ProvenanceBadge, PROVENANCE_DESCRIPTIONS, PROVENANCE_LABELS } from '../../../components/Badges'
import { Callout } from '../../../components/Callout'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Disclosure } from '../../../components/Disclosure'
import type { AuthProtocol, AuthResultEntry, AuthSourceType, AuthenticationAnalysis, IndependentVerification } from '../../../core/analysis/types'
import type { EmailMessage } from '../../../core/email/models/email'
import { useAnalysis } from '../../../app/analysis/context'
import { useSettings } from '../../../app/settings/context'
import { createResolverFromSettings, describeResolver } from '../resolver'
import { TRUST_LABELS, formatIso } from '../labels'
import type { SectionProps } from '../ResultsView'
import { TermText } from '../terms'

const PROTOCOL_INFO: Record<AuthProtocol, { title: string; description: string }> = {
  spf: {
    title: 'SPF',
    description: 'Checks whether the sending IP address was authorised by the envelope sender (Return-Path / MAIL FROM) domain. It does not check the visible From address.',
  },
  dkim: {
    title: 'DKIM',
    description: 'A cryptographic signature added by a sending domain. A valid signature shows the signed parts were not changed since signing by that domain — not that the domain is trustworthy.',
  },
  dmarc: {
    title: 'DMARC',
    description: 'Requires SPF or DKIM to pass for a domain aligned with the visible From domain, and publishes the domain owner’s policy for failures.',
  },
  arc: {
    title: 'ARC',
    description: 'Lets intermediaries (forwarders, mailing lists) record the authentication results they saw. Only useful when you trust the ARC signer.',
  },
}

/** DNS names an online verification will query first; follow-up names (SPF includes, tree walk) are added during evaluation. */
export function plannedQueries(message: EmailMessage, auth: AuthenticationAnalysis): string[] {
  const names = new Set<string>()
  const mailFrom = message.returnPath?.domain
  if (mailFrom) names.add(`TXT ${mailFrom} (SPF record of the envelope sender domain)`)
  for (const signature of auth.dkimSignatures) {
    if (signature.selector && signature.domain) names.add(`TXT ${signature.selector}._domainkey.${signature.domain} (DKIM public key)`)
  }
  const author = auth.alignment.authorDomain ?? message.from[0]?.domain
  if (author) names.add(`TXT _dmarc.${author} (DMARC policy of the From domain)`)
  return [...names]
}

function AuthEntryCard({ entry }: { entry: AuthResultEntry }) {
  const properties = Object.entries(entry.properties)
  return (
    <article className="card card--compact" aria-label={`${entry.protocol.toUpperCase()} result ${entry.result}`}>
      <div className="cluster">
        <AuthResultBadge result={entry.result} />
        <ProvenanceBadge source={entry.sourceType} />
        <ConfidenceBadge confidence={entry.confidence} />
        {entry.online && <span className="badge badge--accent">Online DNS used</span>}
      </div>
      <p style={{ marginTop: 'var(--space-2)' }}><TermText text={entry.explanation} /></p>
      <dl className="dl small">
        {entry.evaluatedDomain && (
          <>
            <dt>Evaluated domain</dt>
            <dd className="break-all">{entry.evaluatedDomain}</dd>
          </>
        )}
        {entry.evaluatedIdentity && (
          <>
            <dt>Evaluated identity</dt>
            <dd className="break-all">{entry.evaluatedIdentity}</dd>
          </>
        )}
        <dt>Reported by (<TermText text="authserv-id" />)</dt>
        <dd className="break-all">{entry.authservId ?? (entry.sourceType === 'independently-verified' ? 'MailTrace' : '—')}</dd>
        <dt>Reporter trust</dt>
        <dd>{TRUST_LABELS[entry.reporterTrust]}</dd>
        {entry.sourceHeaderName && (
          <>
            <dt>Source header</dt>
            <dd className="mono">{entry.sourceHeaderName}</dd>
          </>
        )}
        {entry.reason && (
          <>
            <dt>Reason</dt>
            <dd>{entry.reason}</dd>
          </>
        )}
        {entry.resolver && (
          <>
            <dt>Resolver</dt>
            <dd>{entry.resolver}</dd>
          </>
        )}
        {entry.verifiedAt && (
          <>
            <dt>Verified at</dt>
            <dd>{formatIso(entry.verifiedAt)}</dd>
          </>
        )}
        {properties.map(([key, value]) => (
          <div key={key} style={{ display: 'contents' }}>
            <dt className="mono">{key}</dt>
            <dd className="break-all">{value}</dd>
          </div>
        ))}
      </dl>
      {entry.evidence.length > 0 && (
        <>
          <p className="kv__label">Evidence</p>
          <ul className="evidence-list">
            {entry.evidence.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
      {entry.limitations.length > 0 && (
        <>
          <p className="kv__label">Limitations</p>
          <ul className="small">
            {entry.limitations.map(item => (
              <li key={item}><TermText text={item} /></li>
            ))}
          </ul>
        </>
      )}
      {entry.recommendedSteps.length > 0 && (
        <>
          <p className="kv__label">Recommended next steps</p>
          <ul className="small">
            {entry.recommendedSteps.map(item => (
              <li key={item}><TermText text={item} /></li>
            ))}
          </ul>
        </>
      )}
      {entry.sourceHeader && (
        <Disclosure summary="Show source header">
          <pre className="pre-wrap">{entry.sourceHeader}</pre>
        </Disclosure>
      )}
    </article>
  )
}

function ProtocolPanel({ protocol, entries }: { protocol: AuthProtocol; entries: AuthResultEntry[] }) {
  const info = PROTOCOL_INFO[protocol]
  return (
    <section className="card" aria-labelledby={`auth-${protocol}-heading`}>
      <h3 id={`auth-${protocol}-heading`}><TermText text={info.title} /></h3>
      <p className="small muted"><TermText text={info.description} /></p>
      {entries.length === 0 ? (
        <p>
          <ProvenanceBadge source="unavailable" /> No <TermText text={info.title} /> result was found in the headers{protocol === 'arc' ? ' (ARC is optional).' : '.'}
        </p>
      ) : (
        <div className="stack stack--sm">
          {entries.map(entry => (
            <AuthEntryCard key={entry.id} entry={entry} />
          ))}
        </div>
      )}
    </section>
  )
}

function summarise(entries: AuthResultEntry[]): string {
  return entries.length ? entries.map(e => `${e.result}${e.evaluatedDomain ? ` (${e.evaluatedDomain})` : ''}`).join(', ') : '—'
}

function ComparisonTable({ auth, verification }: { auth: AuthenticationAnalysis; verification: IndependentVerification }) {
  const reported = (protocol: 'spf' | 'dkim' | 'dmarc') => auth[protocol].filter(e => e.sourceType === 'reported')
  const rows: { label: string; reported: string; verified: string }[] = [
    { label: 'SPF', reported: summarise(reported('spf')), verified: summarise(verification.spf ? [verification.spf] : []) },
    { label: 'DKIM', reported: summarise(reported('dkim')), verified: summarise(verification.dkim) },
    { label: 'DMARC', reported: summarise(reported('dmarc')), verified: summarise(verification.dmarc ? [verification.dmarc] : []) },
  ]
  return (
    <div className="table-wrap" role="region" aria-label="Reported versus independently verified" tabIndex={0}>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Check</th>
            <th scope="col">Reported (claim in headers)</th>
            <th scope="col">Independently verified by MailTrace</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.label}>
              <th scope="row"><TermText text={row.label} /></th>
              <td>{row.reported}</td>
              <td>{row.verified}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function VerificationPanel({ result, message }: SectionProps) {
  const { settings } = useSettings()
  const { verifyOnline, session, cancel, isBusy } = useAnalysis()
  const [confirming, setConfirming] = useState(false)
  const [configError, setConfigError] = useState<string | null>(null)
  const enabled = settings.onlineVerification.enabled
  const resolver = describeResolver(settings)
  const planned = useMemo(() => plannedQueries(message, result.authentication), [message, result.authentication])
  const verification = result.authentication.verification
  const verifying = session.status === 'verifying'

  const start = () => {
    setConfirming(false)
    try {
      const instance = createResolverFromSettings(settings)
      setConfigError(null)
      void verifyOnline(instance)
    } catch (error) {
      setConfigError(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <section className="card card--accent" aria-labelledby="verify-heading">
      <h3 id="verify-heading">
        <ShieldCheck size={20} aria-hidden="true" /> Independent verification (optional, online)
      </h3>
      <p className="small">
        <TermText text="Results above marked “Reported” are claims written by mail servers. MailTrace can check SPF, DKIM and DMARC itself by looking up the public DNS records — but only when you ask. Only DNS names and record types are sent to the resolver; no email content, addresses or headers." />
      </p>
      {!message.capabilities.completeHeaders && (
        <p className="small muted"><TermText text="The complete header block is not available, so DKIM signatures cannot be verified for this input." /></p>
      )}
      {!message.capabilities.rawBody && (
        <p className="small muted"><TermText text="The original body is not available, so DKIM body hashes cannot be checked; DKIM verification may be inconclusive." /></p>
      )}
      <div className="cluster">
        <button type="button" className="button button--primary" disabled={!enabled || isBusy} aria-describedby="verify-status" onClick={() => setConfirming(true)}>
          <Globe size={16} aria-hidden="true" /> Verify online…
        </button>
        {verifying && (
          <button type="button" className="button button--secondary" onClick={cancel}>
            <Ban size={16} aria-hidden="true" /> Cancel verification
          </button>
        )}
      </div>
      <p id="verify-status" className="small" role="status" aria-live="polite">
        {!enabled && (
          <>
            Online verification is turned off. You can enable it in <Link to="/settings#online-verification">Settings</Link>.
          </>
        )}
        {enabled && verifying && `Querying DNS via ${resolver.label}…`}
        {enabled && !verifying && `Resolver: ${resolver.label}${resolver.endpoint ? ` (${resolver.endpoint})` : ''}.`}
      </p>
      {configError && (
        <p className="field__error" role="alert">
          {configError}
        </p>
      )}
      {session.verificationError && (
        <Callout tone="warning" role="status">
          {session.verificationError}
        </Callout>
      )}

      <ConfirmDialog
        open={confirming}
        title="Send DNS queries?"
        confirmLabel={resolver.offline ? 'Run offline demonstration' : 'Send DNS queries'}
        onConfirm={start}
        onCancel={() => setConfirming(false)}
      >
        {resolver.offline ? (
          <p>
            The demonstration resolver answers from built-in sample records. <strong>Nothing leaves this device.</strong> It only knows the
            records of the fictional DKIM sample, so other messages will show “not found”.
          </p>
        ) : (
          <p>
            MailTrace will send DNS lookups to <strong>{resolver.label}</strong>
            {resolver.endpoint ? ` (${resolver.endpoint})` : ''}. The resolver operator will see the domain names below and your IP address.
            No email content, addresses, subject or headers are sent.
          </p>
        )}
        <p className="small" style={{ marginBottom: 'var(--space-1)' }}>
          <strong>Initial queries:</strong>
        </p>
        {planned.length ? (
          <ul className="evidence-list">
            {planned.map(name => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        ) : (
          <p className="small">No domains were found to query; verification will probably be inconclusive.</p>
        )}
        <p className="small">
          Additional names referenced by those records may also be queried (SPF include/redirect/a/mx mechanisms, limited to 10 lookups, and
          parent domains for the DMARC organisational-domain lookup).
        </p>
      </ConfirmDialog>

      {verification && (
        <div className="stack stack--sm" style={{ marginTop: 'var(--space-4)' }}>
          <h4>Verification performed {formatIso(verification.performedAt)} via {verification.resolver}</h4>
          <ComparisonTable auth={result.authentication} verification={verification} />
          {verification.spfInputs && (
            <p className="small">
              <strong><TermText text="SPF" /> inputs:</strong> IP {verification.spfInputs.ip ?? 'unknown'}, <TermText text="MAIL FROM" /> {verification.spfInputs.mailFrom ?? 'unknown'}, <TermText text="HELO" />{' '}
              {verification.spfInputs.helo ?? 'unknown'}. <TermText text={verification.spfInputs.derivation} />
            </p>
          )}
          {verification.organizationalDomain && (
            <p className="small">
              <strong><TermText text="Organisational domain (DNS tree walk)" />:</strong> {verification.organizationalDomain.domain}
            </p>
          )}
          {verification.errors.length > 0 && (
            <Callout tone="warning" title="Problems during verification">
              <ul className="small">
                {verification.errors.map(error => (
                  <li key={error}><TermText text={error} /></li>
                ))}
              </ul>
            </Callout>
          )}
          <Disclosure summary={`DNS query log (${verification.queries.length} queries)`}>
            <div className="table-wrap" role="region" aria-label="DNS query log" tabIndex={0}>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Type</th>
                    <th scope="col">Status</th>
                    <th scope="col">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {verification.queries.map((query, index) => (
                    <tr key={`${query.name}-${query.type}-${index}`}>
                      <td className="mono small break-all">{query.name}</td>
                      <td>{query.type}</td>
                      <td>{query.status}</td>
                      <td className="small">{query.durationMs !== undefined ? `${query.durationMs} ms` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Disclosure>
        </div>
      )}
    </section>
  )
}

export function AuthenticationSection(props: SectionProps) {
  const { authentication: auth } = props.result
  const sources: AuthSourceType[] = ['reported', 'independently-verified', 'inferred', 'unavailable']

  return (
    <div className="stack">
      <Callout tone="info" title="Reported results are claims">
        <p>
          <TermText text="Authentication-Results headers are written by receiving servers and can be added by anyone, including the sender. Trust them only when the authserv-id belongs to a server inside your trust boundary." />
        </p>
        <ul className="small">
          {sources.map(source => (
            <li key={source}>
              <strong>{PROVENANCE_LABELS[source]}:</strong> {PROVENANCE_DESCRIPTIONS[source]}
            </li>
          ))}
        </ul>
      </Callout>
      {auth.primary && (
        <p className="small">
          <strong>Results relied on:</strong> <TermText text={auth.primary.explanation} />
        </p>
      )}

      <VerificationPanel {...props} />

      <div className="grid grid--2">
        <ProtocolPanel protocol="spf" entries={auth.spf} />
        <ProtocolPanel protocol="dmarc" entries={auth.dmarc} />
      </div>
      <ProtocolPanel protocol="dkim" entries={auth.dkim} />

      <section className="card" aria-labelledby="dkim-sigs-heading">
        <h3 id="dkim-sigs-heading"><TermText text="DKIM signatures" /></h3>
        {auth.dkimSignatures.length === 0 ? (
          <p className="muted">No <TermText text="DKIM-Signature headers" /> were found.</p>
        ) : (
          <div className="table-wrap" role="region" aria-label="DKIM signatures" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Domain (d=)</th>
                  <th scope="col"><TermText text="Selector" /> (s=)</th>
                  <th scope="col">Algorithm</th>
                  <th scope="col"><TermText text="Canonicalisation" /></th>
                  <th scope="col"><TermText text="Signed headers" /></th>
                  <th scope="col">Timestamps</th>
                  <th scope="col">Problems</th>
                </tr>
              </thead>
              <tbody>
                {auth.dkimSignatures.map(signature => (
                  <tr key={signature.headerIndex}>
                    <td className="break-all">{signature.domain ?? '—'}</td>
                    <td className="break-all">{signature.selector ?? '—'}</td>
                    <td>{signature.algorithm ?? '—'}</td>
                    <td>
                      {signature.headerCanonicalisation}/{signature.bodyCanonicalisation}
                    </td>
                    <td className="small break-all">{signature.signedHeaders.join(', ')}</td>
                    <td className="small">
                      {signature.timestamp ? `t=${formatIso(new Date(signature.timestamp * 1000).toISOString())}` : 't= absent'}
                      {signature.expiration ? `; x=${formatIso(new Date(signature.expiration * 1000).toISOString())}` : ''}
                      {signature.bodyLength !== undefined && <div>l={signature.bodyLength} (partial body signed)</div>}
                    </td>
                    <td className="small"><TermText text={signature.problems.length ? signature.problems.join(' ') : '—'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="alignment-heading">
        <h3 id="alignment-heading"><TermText text="DMARC alignment" /></h3>
        <p><TermText text={auth.alignment.explanation} /></p>
        <dl className="dl small">
          <dt>Author (From) domain</dt>
          <dd>{auth.alignment.authorDomain ?? '—'}</dd>
          <dt><TermText text="Organisational domain" /></dt>
          <dd>
            {auth.alignment.authorOrganizationalDomain ?? '—'}{' '}
            <span className="muted">
              (method:{' '}
              {auth.alignment.organizationalDomainMethod === 'psl-approximation'
                ? 'offline Public Suffix List approximation'
                : auth.alignment.organizationalDomainMethod === 'dns-tree-walk'
                  ? <TermText text="DNS tree walk (RFC 9989)" />
                  : 'unavailable'}
              )
            </span>
          </dd>
        </dl>
        <div className="table-wrap" role="region" aria-label="Alignment checks" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Identifier</th>
                <th scope="col">Domain</th>
                <th scope="col">Authenticated</th>
                <th scope="col"><TermText text="Relaxed alignment" /></th>
                <th scope="col"><TermText text="Strict alignment" /></th>
                <th scope="col">Basis</th>
              </tr>
            </thead>
            <tbody>
              {auth.alignment.checks.map(check => (
                <tr key={`${check.identifier}-${check.domain}`}>
                  <th scope="row"><TermText text={check.identifier.toUpperCase()} /></th>
                  <td className="break-all">{check.domain ?? '—'}</td>
                  <td>{yesNo(check.authenticated)}</td>
                  <td>{yesNo(check.relaxed)}</td>
                  <td>{yesNo(check.strict)}</td>
                  <td>
                    <ProvenanceBadge source={check.basis} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {auth.alignment.limitations.length > 0 && (
          <ul className="small muted">
            {auth.alignment.limitations.map(item => (
              <li key={item}><TermText text={item} /></li>
            ))}
          </ul>
        )}
      </section>

      {auth.policy && (
        <section className="card" aria-labelledby="policy-heading">
          <h3 id="policy-heading">Published <TermText text="DMARC policy" /></h3>
          <dl className="dl small">
            <dt>Record found at</dt>
            <dd>_dmarc.{auth.policy.recordDomain}</dd>
            <dt>Policy (p=)</dt>
            <dd>{auth.policy.policy ?? '—'}</dd>
            <dt>Subdomain policy (sp=)</dt>
            <dd>{auth.policy.subdomainPolicy ?? '—'}</dd>
            {auth.policy.nonExistentPolicy && (
              <>
                <dt>Non-existent subdomain policy (np=)</dt>
                <dd>{auth.policy.nonExistentPolicy}</dd>
              </>
            )}
            <dt>Alignment modes</dt>
            <dd>
              DKIM {auth.policy.adkim}, SPF {auth.policy.aspf}
            </dd>
            <dt>Testing (t=y)</dt>
            <dd>{auth.policy.testing ? 'Yes' : 'No'}</dd>
          </dl>
          <pre className="pre-wrap">{auth.policy.record}</pre>
          {auth.policy.problems.length > 0 && (
            <ul className="small">
              {auth.policy.problems.map(item => (
                <li key={item}><TermText text={item} /></li>
              ))}
            </ul>
          )}
        </section>
      )}

      <ProtocolPanel protocol="arc" entries={auth.arc} />

      {auth.notes.length > 0 && (
        <section aria-labelledby="auth-notes-heading">
          <h3 id="auth-notes-heading">Notes</h3>
          <ul className="small">
            {auth.notes.map(note => (
              <li key={note}><TermText text={note} /></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function yesNo(value: boolean | null): string {
  return value === null ? 'Undetermined' : value ? 'Yes' : 'No'
}
