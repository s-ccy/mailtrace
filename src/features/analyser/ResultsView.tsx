import { lazy, Suspense } from 'react'
import { Download, FileCode, Fingerprint, Link as LinkIcon, ListChecks, Route, ScanSearch, ShieldCheck, UserRound } from 'lucide-react'
import type { AnalysisResult } from '../../core/analysis/types'
import type { EmailMessage } from '../../core/email/models/email'
import { Tabs, type TabItem } from '../../components/Tabs'
import { SECTION_LABELS } from './labels'
import { OverviewSection } from './sections/OverviewSection'
import type { AnalysisResultTab } from '../../app/analysis/context'

const HeadersSection = lazy(() => import('./sections/HeadersSection').then(m => ({ default: m.HeadersSection })))
const RoutingSection = lazy(() => import('./sections/RoutingSection').then(m => ({ default: m.RoutingSection })))
const AuthenticationSection = lazy(() => import('./sections/AuthenticationSection').then(m => ({ default: m.AuthenticationSection })))
const IdentitySection = lazy(() => import('./sections/IdentitySection').then(m => ({ default: m.IdentitySection })))
const UrlsSection = lazy(() => import('./sections/UrlsSection').then(m => ({ default: m.UrlsSection })))
const FindingsSection = lazy(() => import('./sections/FindingsSection').then(m => ({ default: m.FindingsSection })))
const RawSection = lazy(() => import('./sections/RawSection').then(m => ({ default: m.RawSection })))
const ExportSection = lazy(() => import('./sections/ExportSection').then(m => ({ default: m.ExportSection })))

export type ResultTab = AnalysisResultTab

export interface SectionProps {
  result: AnalysisResult
  message: EmailMessage
  onNavigate?: (section: ResultTab) => void
}

const ICON = { size: 16, 'aria-hidden': true } as const

interface ResultsViewProps extends SectionProps {
  section: ResultTab
  onSectionChange: (section: ResultTab) => void
}

export function ResultsView({ result, message, section, onSectionChange }: ResultsViewProps) {
  const present = result.headers.filter(header => header.present).length
  const tabs: TabItem<ResultTab>[] = [
    { id: 'overview', label: SECTION_LABELS.overview, icon: <ScanSearch {...ICON} /> },
    { id: 'headers', label: SECTION_LABELS.headers, icon: <FileCode {...ICON} />, count: present },
    { id: 'routing', label: SECTION_LABELS.routing, icon: <Route {...ICON} />, count: result.routing.hops.length },
    { id: 'authentication', label: SECTION_LABELS.authentication, icon: <ShieldCheck {...ICON} /> },
    { id: 'identity', label: SECTION_LABELS.identity, icon: <UserRound {...ICON} />, count: result.identity.issues.length || undefined },
    { id: 'urls', label: SECTION_LABELS.urls, icon: <LinkIcon {...ICON} />, count: result.urls.urls.length },
    { id: 'findings', label: SECTION_LABELS.findings, icon: <ListChecks {...ICON} />, count: result.findings.length },
    { id: 'raw', label: SECTION_LABELS.raw, icon: <Fingerprint {...ICON} /> },
    { id: 'export', label: SECTION_LABELS.export, icon: <Download {...ICON} /> },
  ]
  return (
    <section aria-labelledby="results-heading" className="results">
      <h2 id="results-heading" className="visually-hidden">
        Analysis results
      </h2>
      <Tabs tabs={tabs} selected={section} onSelect={onSectionChange} label="Analysis sections" idPrefix="analyser">
        <SectionContent section={section} result={result} message={message} onNavigate={onSectionChange} />
      </Tabs>
    </section>
  )
}

/** Renders a single analyser section; also used inline by training pages. */
export function SectionContent({ section, ...props }: SectionProps & { section: ResultTab }) {
  return (
    <Suspense fallback={<p role="status">Loading section…</p>}>
      {section === 'overview' && <OverviewSection {...props} />}
      {section === 'headers' && <HeadersSection {...props} />}
      {section === 'routing' && <RoutingSection {...props} />}
      {section === 'authentication' && <AuthenticationSection {...props} />}
      {section === 'identity' && <IdentitySection {...props} />}
      {section === 'urls' && <UrlsSection {...props} />}
      {section === 'findings' && <FindingsSection {...props} />}
      {section === 'raw' && <RawSection {...props} />}
      {section === 'export' && <ExportSection {...props} />}
    </Suspense>
  )
}

