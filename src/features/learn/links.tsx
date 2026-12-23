import { Link } from 'react-router-dom'
import { ScanSearch } from 'lucide-react'
import type { AnalyserLink as AnalyserLinkData } from '../../content/types'
import type { AnalyserSection } from '../../core/analysis/types'
import { getSample } from '../../content/sample-emails'
import { RfcText } from '../../components/RfcText'

export function analyserHref(section: AnalyserSection, sampleId?: string): string {
  const params = new URLSearchParams()
  if (sampleId) params.set('sample', sampleId)
  params.set('section', section)
  return `/analyser?${params.toString()}`
}

export function AnalyserLinkCard({ link }: { link: AnalyserLinkData }) {
  const unavailable = link.sampleId !== undefined && !getSample(link.sampleId)
  return (
    <li className="card card--compact">
      {unavailable ? (
        <strong>{link.label}</strong>
      ) : (
        <Link to={analyserHref(link.section, link.sampleId)} className="cluster" style={{ fontWeight: 600 }}>
          <ScanSearch size={16} aria-hidden="true" /> {link.label}
        </Link>
      )}
      <p className="small muted" style={{ margin: 'var(--space-1) 0 0' }}>
        <RfcText text={unavailable ? 'This sample is not available yet.' : link.description} />
      </p>
    </li>
  )
}

export function chapterHref(pathId: string, chapterId: string): string {
  return `/learn/${pathId}/${chapterId}`
}
