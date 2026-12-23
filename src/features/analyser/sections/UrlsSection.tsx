import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown, ExternalLink as ExternalIcon, Search } from 'lucide-react'
import { SeverityBadge } from '../../../components/Badges'
import { Callout } from '../../../components/Callout'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { CopyButton } from '../../../components/CopyButton'
import { Disclosure } from '../../../components/Disclosure'
import type { AnalysedUrl } from '../../../core/analysis/types'
import type { SectionProps } from '../ResultsView'
import { TermText } from '../terms'
import { useAnalysis } from '../../../app/analysis/context'

interface InvestigationTarget {
  id: string
  service: string
  label: string
  /** What will be disclosed to the third party. */
  sends: string
  href: string
}

export function investigationTargets(url: AnalysedUrl): InvestigationTarget[] {
  const host = url.asciiHostname ?? url.hostname
  const targets: InvestigationTarget[] = []
  if (host) {
    targets.push({
      id: 'vt-domain',
      service: 'VirusTotal',
      label: 'VirusTotal — domain report',
      sends: `the domain name “${host}”`,
      href: `https://www.virustotal.com/gui/domain/${encodeURIComponent(host)}`,
    })
    targets.push({
      id: 'urlscan-domain',
      service: 'urlscan.io',
      label: 'urlscan.io — search existing scans of the domain',
      sends: `the domain name “${host}”`,
      href: `https://urlscan.io/search/#${encodeURIComponent(`domain:${host}`)}`,
    })
  }
  if (/^https?$/i.test(url.scheme)) {
    targets.push({
      id: 'vt-url',
      service: 'VirusTotal',
      label: 'VirusTotal — search for the full URL',
      sends: 'the full URL, including any path and query string (which may contain personal tracking tokens)',
      href: `https://www.virustotal.com/gui/search/${encodeURIComponent(encodeURIComponent(url.original))}`,
    })
  }
  return targets
}

function InvestigationMenu({ url, onChoose }: { url: AnalysedUrl; onChoose: (target: InvestigationTarget) => void }) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const itemsRef = useRef<(HTMLButtonElement | null)[]>([])
  const targets = investigationTargets(url)

  useEffect(() => {
    if (open) itemsRef.current[0]?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      const root = buttonRef.current?.parentElement
      if (root && !root.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open])

  if (targets.length === 0) return null

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  const onMenuKey = (event: KeyboardEvent<HTMLUListElement>) => {
    const items = itemsRef.current.filter((item): item is HTMLButtonElement => !!item)
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      items[(index + 1) % items.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      items[(index - 1 + items.length) % items.length]?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      items[0]?.focus()
    } else if (event.key === 'End') {
      event.preventDefault()
      items[items.length - 1]?.focus()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className="menu">
      <button
        ref={buttonRef}
        type="button"
        className="button button--secondary button--small"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(value => !value)}
      >
        <Search size={14} aria-hidden="true" /> External investigation… <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <ul id={menuId} role="menu" className="menu__list" aria-label="External investigation services" onKeyDown={onMenuKey}>
          {targets.map((target, index) => (
            <li key={target.id} role="none">
              <button
                ref={element => {
                  itemsRef.current[index] = element
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="menu__item"
                onClick={() => {
                  setOpen(false)
                  onChoose(target)
                }}
              >
                {target.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function UrlCard({ url, onInvestigate }: { url: AnalysedUrl; onInvestigate: (target: InvestigationTarget) => void }) {
  const display = url.unicodeHostname ?? url.hostname
  const highest = url.indicators.reduce<AnalysedUrl['indicators'][number] | undefined>(
    (worst, indicator) => (!worst || ['critical', 'high', 'medium', 'low', 'informational'].indexOf(indicator.severity) < ['critical', 'high', 'medium', 'low', 'informational'].indexOf(worst.severity) ? indicator : worst),
    undefined,
  )
  return (
    <article className="card card--compact" aria-label={`URL with host ${display ?? 'unknown'}`}>
      <div className="cluster cluster--between">
        <div className="cluster">
          {highest ? <SeverityBadge severity={highest.severity} /> : <span className="badge">No indicators</span>}
          <span className="badge">{url.scheme || 'no scheme'}</span>
          {url.shortener && <span className="badge badge--warning">Shortener: {url.shortener}</span>}
          {url.punycode && <span className="badge badge--warning"><TermText text="Punycode" /></span>}
          {url.ip && <span className="badge badge--warning"><TermText text="IP address" /> host</span>}
        </div>
        <div className="cluster">
          <CopyButton text={url.original} label="URL" small showText />
          <InvestigationMenu url={url} onChoose={onInvestigate} />
        </div>
      </div>
      {/* Shown as text only: email URLs are never rendered as clickable links. */}
      <p className="mono small break-all" style={{ marginTop: 'var(--space-2)' }}>
        {url.original}
      </p>
      <dl className="dl small">
        <dt>Host (as displayed)</dt>
        <dd className="break-all">{display ?? '—'}</dd>
        {url.asciiHostname && url.asciiHostname !== display && (
          <>
            <dt>Host (ASCII / <TermText text="punycode" />)</dt>
            <dd className="break-all mono">{url.asciiHostname}</dd>
          </>
        )}
        <dt>Registrable domain</dt>
        <dd className="break-all">{url.registrableDomain ?? '—'}</dd>
        {url.anchorMismatch && (
          <>
            <dt>Link text vs target</dt>
            <dd className="break-all">
              Text shows “{url.anchorMismatch.displayed}” but points to “{url.anchorMismatch.actual}”
            </dd>
          </>
        )}
        <dt>Found in</dt>
        <dd>
          {url.occurrences
            .map(o => `${o.source}${o.headerName ? ` (${o.headerName})` : ''}${o.element ? ` <${o.element}>` : ''}`)
            .filter((value, index, all) => all.indexOf(value) === index)
            .join(', ')}
        </dd>
        {url.occurrences.some(o => o.anchorText) && (
          <>
            <dt>Anchor text</dt>
            <dd className="break-all">
              {[...new Set(url.occurrences.map(o => o.anchorText).filter(Boolean))].map(text => `“${text}”`).join(', ')}
            </dd>
          </>
        )}
      </dl>
      <p className="small">{url.explanation}</p>
      {url.parseError && <p className="small field__error">{url.parseError}</p>}
      {url.confusables.length > 0 && (
        <p className="small">
          <strong><TermText text="Look-alike characters" />:</strong>{' '}
          {url.confusables.map(c => `“${c.character}” (${c.codePoint}) resembles “${c.resembles}”`).join('; ')}
        </p>
      )}
      {url.indicators.length > 0 && (
        <Disclosure summary={`${url.indicators.length} indicator${url.indicators.length === 1 ? '' : 's'}`}>
          <ul className="plain-list">
            {url.indicators.map(indicator => (
              <li key={indicator.ruleId}>
                <SeverityBadge severity={indicator.severity} /> <strong><TermText text={indicator.label} /></strong>{' '}
                <span className="muted mono small">({indicator.ruleId})</span>
                <div className="small"><TermText text={indicator.explanation} /></div>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </article>
  )
}

export function UrlsSection({ result }: SectionProps) {
  const { urls } = result
  const { view, updateView } = useAnalysis()
  const query = view.urlQuery
  const onlyIndicators = view.urlsOnlyIndicators
  const [pending, setPending] = useState<InvestigationTarget | null>(null)
  const visible = urls.urls.filter(
    url =>
      (!onlyIndicators || url.indicators.length > 0) &&
      (!query || `${url.original} ${url.unicodeHostname ?? ''} ${url.registrableDomain ?? ''}`.toLowerCase().includes(query.toLowerCase())),
  )

  const open = () => {
    if (!pending) return
    window.open(pending.href, '_blank', 'noopener,noreferrer')
    setPending(null)
  }

  return (
    <div className="stack">
      <Callout tone="info" title="Links are never opened">
        <p>
          <TermText text="URLs" /> are shown as plain text and are never fetched, previewed or made clickable. To look one up in an external reputation service,
          use “External investigation…”: you will be asked to confirm first, because that sends data to a third party.
        </p>
      </Callout>
      <p className="small">
        {urls.urls.length} unique URL{urls.urls.length === 1 ? '' : 's'} from {urls.totalOccurrences} occurrence{urls.totalOccurrences === 1 ? '' : 's'}. Sources
        scanned: {urls.sourcesScanned.join(', ') || 'none'}.
      </p>
      {urls.limitReached && (
        <Callout tone="warning" title="URL limit reached">
          Only the first URLs were analysed. You can raise the limit in Settings.
        </Callout>
      )}
      {urls.urls.length > 0 && (
        <div className="toolbar">
          <div className="field field--grow">
            <label className="field__label" htmlFor="url-search">
              Filter URLs
            </label>
            <div className="search-input">
              <Search size={16} aria-hidden="true" />
              <input id="url-search" className="input" type="search" value={query} onChange={event => updateView({ urlQuery: event.target.value })} />
            </div>
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={onlyIndicators} onChange={event => updateView({ urlsOnlyIndicators: event.target.checked })} /> Only URLs with indicators
          </label>
        </div>
      )}
      {urls.urls.length === 0 ? (
        <p className="muted">No URLs were found{result.overview.bodyAvailable ? '.' : ' — the message body is not available, so only headers were scanned.'}</p>
      ) : (
        <div className="stack stack--sm">
          <p className="small muted" role="status" aria-live="polite">
            Showing {visible.length} of {urls.urls.length}
          </p>
          {visible.map(url => (
            <UrlCard key={url.id} url={url} onInvestigate={setPending} />
          ))}
        </div>
      )}
      <ConfirmDialog
        open={pending !== null}
        title="Open an external service?"
        confirmLabel={`Open ${pending?.service ?? 'service'} in a new tab`}
        onConfirm={open}
        onCancel={() => setPending(null)}
        tone="danger"
      >
        <p>
          This will open <strong>{pending?.service}</strong> in a new browser tab and send it {pending?.sends}. The service may log, store or
          share what you submit, and your IP address will be visible to it.
        </p>
        <p className="small">
          MailTrace itself never visits the suspicious link. Do not do this for confidential messages unless your organisation allows it.
        </p>
        <p className="small mono break-all">
          <ExternalIcon size={12} aria-hidden="true" /> {pending?.href}
        </p>
      </ConfirmDialog>
    </div>
  )
}
