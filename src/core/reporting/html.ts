import type { EmailMessage } from '../email/models/email'
import type { AnalysisResult, AuthResultEntry, Finding } from '../analysis/types'
import { escapeHtml as e, formatDuration } from '../../utils/format'
import { buildReportModel } from './model'
import type { ReportModel, ReportOptions } from './model'

const CSS = `
*{box-sizing:border-box}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1a1a1a;background:#fff;margin:0 auto;max-width:960px;padding:24px;line-height:1.45;font-size:14px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;border-bottom:2px solid #d0d7de;padding-bottom:4px;margin-top:32px}h3{font-size:15px;margin:16px 0 4px}
table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid #d0d7de;padding:4px 6px;text-align:left;vertical-align:top;word-break:break-word}th{background:#f3f4f6}
code,pre{font-family:ui-monospace,Consolas,monospace;font-size:12px}pre{white-space:pre-wrap;word-break:break-all;background:#f6f8fa;border:1px solid #d0d7de;padding:8px}
.meta{color:#555}.notice{border:1px solid #9a6700;background:#fff8c5;padding:8px 12px;margin:12px 0}
.sev{display:inline-block;padding:0 6px;border-radius:3px;font-weight:600;font-size:12px;border:1px solid #444}
.sev-critical{background:#4c0000;color:#fff}.sev-high{background:#a40e26;color:#fff}.sev-medium{background:#bc4c00;color:#fff}.sev-low{background:#fff1c2;color:#000}.sev-informational{background:#eef;color:#000}
.finding{border:1px solid #d0d7de;border-left:4px solid #888;padding:8px 12px;margin:8px 0;page-break-inside:avoid}
.prov{font-size:12px;color:#444}ul{margin:4px 0 4px 20px;padding:0}
@media print{body{max-width:none;padding:0;font-size:11px}h2{page-break-after:avoid}.finding,tr{page-break-inside:avoid}}
`

const sev = (s: string) => `<span class="sev sev-${e(s)}">${e(s)}</span>`
const list = (items: string[]) => (items.length ? `<ul>${items.map(i => `<li>${e(i)}</li>`).join('')}</ul>` : '<p class="meta">None.</p>')
const row = (label: string, value: unknown) => `<tr><th scope="row">${e(label)}</th><td>${e(value === undefined || value === '' ? '—' : value)}</td></tr>`

function findingHtml(f: Finding): string {
  return `<div class="finding"><h3>${sev(f.severity)} ${e(f.title)} <code>${e(f.ruleId)}</code></h3>
<p>${e(f.description)}</p>
<p><strong>Kind:</strong> ${e(f.kind)} · <strong>Confidence:</strong> ${e(f.confidence)}</p>
<p><strong>Why it matters:</strong> ${e(f.whyItMatters)}</p>
<strong>Evidence</strong>${list(f.evidence)}
${f.limitations.length ? `<strong>Limitations</strong>${list(f.limitations)}` : ''}
<p><strong>Recommended action:</strong> ${e(f.recommendedAction)}</p></div>`
}

function authRows(entries: AuthResultEntry[]): string {
  return entries.map(a => `<tr><td>${e(a.protocol.toUpperCase())}</td><td><strong>${e(a.result)}</strong>${a.reason ? `<br><span class="prov">${e(a.reason)}</span>` : ''}</td><td>${e(a.evaluatedDomain ?? '—')}</td>
<td class="prov">${e(a.sourceType)}${a.authservId ? ` · ${e(a.authservId)}` : ''} · reporter ${e(a.reporterTrust)} · confidence ${e(a.confidence)}${a.online ? ` · online via ${e(a.resolver ?? 'DoH')}` : ''}</td>
<td>${e(a.explanation)}${a.limitations.length ? list(a.limitations) : ''}</td></tr>`).join('')
}

function render(model: ReportModel): string {
  const r: AnalysisResult = model.analysis
  const o = r.overview
  const auth = r.authentication
  const parts: string[] = []
  parts.push(`<header><h1>MailTrace investigation report</h1>
<p class="meta">Generated ${e(model.generatedAt)} · Report format ${e(model.reportFormatVersion)} · Engine ${e(model.generator.engineVersion)}${model.generator.appVersion ? ` · App ${e(model.generator.appVersion)}` : ''} · Analysed ${e(r.analysedAt)}</p>
<div class="notice" role="note"><strong>Disclaimer.</strong> ${e(model.disclaimer)}</div>
<div class="notice" role="note"><strong>Privacy.</strong> ${e(model.privacy)}</div></header>`)

  parts.push(`<section><h2>Summary</h2><p><strong>${e(r.summary.headline)}</strong> (assessment: ${e(r.summary.assessment)})</p>
<p>Indicator score: <strong>${e(r.summary.score.value)}</strong> / ${e(r.summary.score.max)}</p>
${list(r.summary.explanation)}
<h3>Uncertainty</h3>${list(r.summary.uncertainty)}
<p class="prov">${e(r.summary.score.method)}</p>
<table><tr>${Object.entries(r.summary.counts).map(([k]) => `<th>${e(k)}</th>`).join('')}</tr><tr>${Object.values(r.summary.counts).map(v => `<td>${e(v)}</td>`).join('')}</tr></table></section>`)

  parts.push(`<section><h2>Overview</h2><table>
${row('Subject', o.subject)}${row('From', o.from)}${row('To', o.to)}${row('Date', o.date?.iso ?? o.date?.raw)}${row('Message-ID', o.messageId)}
${row('Format', o.format)}${row('Source file', r.source.filename)}${row('Header fields', o.headerCount)}${row('Received hops', o.hopCount)}${row('URLs', o.urlCount)}${row('Attachments', o.attachmentCount)}
${row('Body available', o.bodyAvailable ? 'yes' : 'no')}${row('Raw body available (DKIM body hash)', o.rawBodyAvailable ? 'yes' : 'no')}</table></section>`)

  parts.push(`<section><h2>Findings (${e(r.findings.length)})</h2>${r.findings.length ? r.findings.map(findingHtml).join('') : '<p>No findings.</p>'}</section>`)

  parts.push(`<section><h2>Authentication</h2>${list(auth.notes)}
${auth.primary ? `<p class="prov"><strong>Results relied upon:</strong> ${e(auth.primary.explanation)}</p>` : ''}
<table><thead><tr><th>Protocol</th><th>Result</th><th>Domain</th><th>Provenance</th><th>Explanation</th></tr></thead><tbody>
${authRows([...auth.spf, ...auth.dkim, ...auth.dmarc, ...auth.arc])}</tbody></table>
${auth.verification ? `<h3>Independent verification</h3><table>${row('Performed at', auth.verification.performedAt)}${row('Resolver', auth.verification.resolver)}${row('Errors', auth.verification.errors.join('; '))}</table>${auth.verification.spf || auth.verification.dmarc || auth.verification.dkim.length ? `<table><tbody>${authRows([...(auth.verification.spf ? [auth.verification.spf] : []), ...auth.verification.dkim, ...(auth.verification.dmarc ? [auth.verification.dmarc] : [])])}</tbody></table>` : ''}` : ''}
<h3>DMARC alignment</h3><p>${e(auth.alignment.explanation)}</p>
<table><thead><tr><th>Identifier</th><th>Domain</th><th>Basis</th><th>Authenticated</th><th>Relaxed</th><th>Strict</th></tr></thead><tbody>
${auth.alignment.checks.map(c => `<tr><td>${e(c.identifier.toUpperCase())}</td><td>${e(c.domain ?? '—')}</td><td>${e(c.basis)}</td><td>${e(String(c.authenticated))}</td><td>${e(String(c.relaxed))}</td><td>${e(String(c.strict))}</td></tr>`).join('')}</tbody></table>
<p class="prov">Author domain: ${e(auth.alignment.authorDomain ?? '—')} · Organizational Domain: ${e(auth.alignment.authorOrganizationalDomain ?? '—')} (${e(auth.alignment.organizationalDomainMethod)})</p>
${list(auth.alignment.limitations)}</section>`)

  parts.push(`<section><h2>Sender identity</h2><table><thead><tr><th>Field</th><th>Address</th><th>Domain</th><th>Organizational Domain</th><th>Source</th></tr></thead><tbody>
${r.identity.fields.map(f => `<tr><td>${e(f.field)}</td><td>${e(f.address ?? f.raw ?? '—')}</td><td>${e(f.domain ?? '—')}</td><td>${e(f.organizationalDomain ?? '—')}</td><td>${e(f.source)}</td></tr>`).join('')}</tbody></table>
${r.identity.issues.map(i => `<div class="finding"><h3>${sev(i.severity)} ${e(i.title)}</h3><p>${e(i.description)}</p><p>${e(i.significance)}</p>${list(i.evidence)}<strong>Legitimate explanations</strong>${list(i.legitimateExplanations)}</div>`).join('')}</section>`)

  const routing = r.routing
  parts.push(`<section><h2>Routing</h2><p>${e(routing.textDescription)}</p><p class="prov">${e(routing.trustBoundary.explanation)}</p>
${routing.originatingHop ? `<p><strong>Likely originating hop:</strong> ${e(routing.originatingHop.explanation)} (confidence ${e(routing.originatingHop.confidence)})</p>` : ''}
<table><thead><tr><th>#</th><th>From (HELO / rDNS / IP)</th><th>By</th><th>Protocol / TLS</th><th>Time</th><th>Delay</th><th>Trust</th><th>Warnings</th></tr></thead><tbody>
${routing.hops.map(h => `<tr><td>${e(h.hopNumber)}</td><td>${e([h.helo ?? h.fromHost, h.reverseDns, h.fromIp ? `${h.fromIp.ip} (${h.fromIp.classification})` : undefined].filter(Boolean).join(' / ') || '—')}</td><td>${e(h.byHost ?? '—')}</td>
<td>${e([h.protocol, h.tls].filter(Boolean).join(' · ') || '—')}</td><td>${e(h.timestamp?.iso ?? h.timestamp?.raw ?? '—')}</td><td>${e(h.delaySeconds === undefined ? '—' : formatDuration(h.delaySeconds))}</td><td>${e(h.trust)}</td><td>${h.warnings.length ? list(h.warnings) : ''}</td></tr>`).join('')}</tbody></table>
${list(routing.warnings.map(w => w.message))}<h3>Limitations</h3>${list(routing.limitations ?? [])}
${routing.relatedHeaders?.length ? `<h3>Related headers</h3>${list(routing.relatedHeaders.map(h => `${h.name}: ${h.value} — ${h.note}`))}` : ''}</section>`)

  parts.push(`<section><h2>Links (${e(r.urls.urls.length)})</h2><p class="prov">Sources scanned: ${e(r.urls.sourcesScanned.join('; '))}. Links were never visited.${r.urls.limitReached ? ' The URL limit was reached.' : ''}</p>
<table><thead><tr><th>URL (as text)</th><th>Host</th><th>Registrable domain</th><th>Indicators</th></tr></thead><tbody>
${r.urls.urls.map(u => `<tr><td><code>${e(u.original)}</code>${u.occurrences.some(x => x.anchorText) ? `<br><span class="prov">Link text: ${e(u.occurrences.find(x => x.anchorText)?.anchorText)}</span>` : ''}</td><td>${e(u.unicodeHostname && u.unicodeHostname !== u.asciiHostname ? `${u.unicodeHostname} (${u.asciiHostname})` : u.hostname ?? '—')}</td><td>${e(u.registrableDomain ?? '—')}</td><td>${u.indicators.length ? list(u.indicators.map(i => `[${i.severity}] ${i.label}: ${i.explanation}`)) : 'None'}</td></tr>`).join('')}</tbody></table></section>`)

  parts.push(`<section><h2>Attachments (${e(r.attachments.length)})</h2><p class="prov">Metadata only; attachments were never opened.</p>
<table><thead><tr><th>Filename</th><th>Declared type</th><th>Size</th><th>Indicators</th></tr></thead><tbody>
${r.attachments.map(a => `<tr><td>${e(a.attachment.filename)}</td><td>${e(a.attachment.mimeType)}</td><td>${e(a.attachment.size >= 0 ? `${a.attachment.size} bytes` : 'unknown')}</td><td>${a.indicators.length ? list(a.indicators.map(i => `[${i.severity}] ${i.label}: ${i.explanation}`)) : 'None'}</td></tr>`).join('')}</tbody></table></section>`)

  parts.push(`<section><h2>MITRE ATT&amp;CK associations</h2>${r.mitre.length ? r.mitre.map(m => `<div class="finding"><h3>${e(m.techniqueId)} ${e(m.name)}</h3><p>${e(m.reason)} (confidence ${e(m.confidence)})</p>${list(m.evidence)}<p class="prov">${e(m.caveat)} Reference: ${e(m.url)}</p></div>`).join('') : '<p>No technique association is supported by the evidence.</p>'}</section>`)

  parts.push(`<section><h2>Checks not performed</h2><table><thead><tr><th>Check</th><th>Reason</th><th>Impact</th></tr></thead><tbody>
${r.missingChecks.map(c => `<tr><td>${e(c.check)}</td><td>${e(c.reason)}</td><td>${e(c.impact)}</td></tr>`).join('')}</tbody></table>
${r.parsingWarnings.length ? `<h3>Parsing warnings</h3>${list(r.parsingWarnings)}` : ''}</section>`)

  parts.push(`<section><h2>Header fields</h2><table><thead><tr><th>Field</th><th>Value</th><th>Anomalies</th></tr></thead><tbody>
${r.headers.filter(h => h.present).map(h => h.occurrences.map(oc => `<tr><td>${e(h.name)}</td><td><code>${e(oc.decoded || oc.value)}</code></td><td>${oc.anomalies.length ? list(oc.anomalies) : ''}</td></tr>`).join('')).join('')}</tbody></table></section>`)

  if (model.message) {
    parts.push(`<section><h2>Raw headers (sensitive)</h2><pre>${e(model.message.rawHeaders)}</pre>
${model.message.bodyText ? `<h2>Body text (sensitive)</h2><pre>${e(model.message.bodyText)}</pre>` : ''}
${model.message.bodyHtml ? `<h2>Body HTML source (sensitive, shown as text, not rendered)</h2><pre>${e(model.message.bodyHtml)}</pre>` : ''}</section>`)
  }
  parts.push(`<footer><p class="meta">${e(model.disclaimer)}</p></footer>`)

  return `<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MailTrace report</title><style>${CSS}</style></head>
<body>
${parts.join('\n')}
</body></html>
`
}

/**
 * Self-contained, print-friendly HTML report: inline CSS only, no scripts, no remote resources,
 * every value HTML-escaped. Sensitive data is minimised unless `includeSensitive` is set.
 */
export function buildHtmlReport(result: AnalysisResult, message: EmailMessage | undefined, options: ReportOptions): string {
  return render(buildReportModel(result, message, options))
}
