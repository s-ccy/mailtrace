import { Callout } from '../../../components/Callout'
import { CopyButton } from '../../../components/CopyButton'
import { Disclosure } from '../../../components/Disclosure'
import { formatBytes } from '../labels'
import type { SectionProps } from '../ResultsView'
import { TermText } from '../terms'
import { useAnalysis } from '../../../app/analysis/context'

const MAX_PREVIEW = 200_000

function TextBlock({ text, label, wrap }: { text: string; label: string; wrap: boolean }) {
  const truncated = text.length > MAX_PREVIEW
  return (
    <>
      <div className="cluster cluster--between">
        <span className="small muted">
          {text.length.toLocaleString()} characters{truncated ? ` — first ${MAX_PREVIEW.toLocaleString()} shown` : ''}
        </span>
        <CopyButton text={text} label={label} small />
      </div>
      <pre className={wrap ? 'pre-wrap' : 'pre-scroll'} tabIndex={0} aria-label={label}>
        {truncated ? text.slice(0, MAX_PREVIEW) : text}
      </pre>
    </>
  )
}

export function RawSection({ result, message }: SectionProps) {
  const { view, updateView } = useAnalysis()
  const wrap = view.rawWrap
  const { body } = message

  return (
    <div className="stack">
      <label className="checkbox">
        <input type="checkbox" checked={wrap} onChange={event => updateView({ rawWrap: event.target.checked })} /> Wrap long lines
      </label>

      <section className="card" aria-labelledby="raw-headers-heading">
        <h3 id="raw-headers-heading">Raw <TermText text="headers" /></h3>
        <TextBlock text={message.rawHeaders} label="raw headers" wrap={wrap} />
      </section>

      <section className="card" aria-labelledby="body-heading">
        <h3 id="body-heading">Message body</h3>
        <Callout tone="info">
          The body is shown as plain text only. HTML is displayed as source code and is never rendered; images and remote content are never
          loaded.
        </Callout>
        {!body.available && <p className="muted">No body is available for this input (for example, only headers were pasted).</p>}
        {body.truncated && <p className="small">The body was shortened because it exceeded the configured size limit.</p>}
        {body.text !== undefined && (
          <Disclosure summary="Plain-text body" defaultOpen>
            <TextBlock text={body.text} label="plain-text body" wrap={wrap} />
          </Disclosure>
        )}
        {body.html !== undefined && (
          <Disclosure summary="HTML body (source, not rendered)">
            <TextBlock text={body.html} label="HTML source" wrap={wrap} />
          </Disclosure>
        )}
      </section>

      <section className="card" aria-labelledby="mime-heading">
        <h3 id="mime-heading"><TermText text="MIME" /> structure</h3>
        {message.mime.length === 0 ? (
          <p className="muted">No MIME structure is available.</p>
        ) : (
          <ul className="plain-list mono small" aria-label="MIME parts">
            {message.mime.map(part => {
              const depth = part.path.split('.').length - 1
              return (
                <li key={part.path} style={{ paddingLeft: `${depth * 1.25}rem` }}>
                  <span aria-hidden="true">{depth > 0 ? '└ ' : ''}</span>
                  <span className="visually-hidden">Part </span>
                  {part.path} {part.contentType}
                  {part.charset ? `; charset=${part.charset}` : ''}
                  {part.transferEncoding ? ` · ${part.transferEncoding}` : ''}
                  {part.disposition ? ` · ${part.disposition}` : ''}
                  {part.filename ? ` · “${part.filename}”` : ''}
                  {part.size >= 0 ? ` · ${formatBytes(part.size)}` : ''}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="attachments-heading">
        <h3 id="attachments-heading"><TermText text="Attachments" /> (metadata only)</h3>
        <p className="small muted">Attachments are never opened, previewed or executed.</p>
        {result.attachments.length === 0 ? (
          <p className="muted">No attachments.</p>
        ) : (
          <div className="table-wrap" role="region" aria-label="Attachments" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">File name</th>
                  <th scope="col">Declared type</th>
                  <th scope="col">Size</th>
                  <th scope="col">Indicators</th>
                </tr>
              </thead>
              <tbody>
                {result.attachments.map((item, index) => (
                  <tr key={`${item.attachment.filename}-${index}`}>
                    <td className="break-all">{item.attachment.filename || '(no name)'}</td>
                    <td className="mono small">{item.attachment.mimeType}</td>
                    <td>{formatBytes(item.attachment.size)}</td>
                    <td className="small">
                      {item.indicators.length === 0 && item.attachment.warnings.length === 0
                        ? '—'
                        : [...item.indicators.map(i => `${i.label}: ${i.explanation}`), ...item.attachment.warnings].map(text => <div key={text}>{text}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="warnings-heading">
        <h3 id="warnings-heading">Parsing warnings</h3>
        {message.warnings.length === 0 && result.parsingWarnings.length === 0 ? (
          <p className="muted">No parsing warnings.</p>
        ) : (
          <ul className="small">
            {message.warnings.map((warning, index) => (
              <li key={`${warning.code}-${index}`}>
                <span className="badge">{warning.severity}</span> <TermText text={warning.message} /> <span className="muted mono">({warning.code})</span>
              </li>
            ))}
            {result.parsingWarnings
              .filter(text => !message.warnings.some(w => w.message === text))
              .map(text => (
                <li key={text}><TermText text={text} /></li>
              ))}
          </ul>
        )}
      </section>
    </div>
  )
}
