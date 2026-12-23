import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Play, Search } from 'lucide-react'
import { Page } from '../../components/Page'
import { DifficultyBadge } from '../../components/Badges'
import { Callout } from '../../components/Callout'
import { SAMPLES } from '../../content/sample-emails'
import type { Difficulty, SampleCategory } from '../../content/types'

export const SAMPLE_CATEGORY_LABELS: Record<SampleCategory, string> = {
  legitimate: 'Legitimate',
  suspicious: 'Suspicious',
  phishing: 'Phishing',
  spoofing: 'Spoofing',
  'authentication-failures': 'Authentication failures',
  forwarding: 'Forwarding',
  'mailing-list': 'Mailing list',
  'routing-anomalies': 'Routing anomalies',
  'url-anomalies': 'URL anomalies',
  malformed: 'Malformed',
}

export function SampleLibraryPage() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<SampleCategory | 'all'>('all')
  const [difficulty, setDifficulty] = useState<Difficulty | 'all'>('all')
  const categories = [...new Set(SAMPLES.map(sample => sample.category))]
  const q = query.trim().toLowerCase()
  const visible = SAMPLES.filter(
    sample =>
      (category === 'all' || sample.category === category) &&
      (difficulty === 'all' || sample.difficulty === difficulty) &&
      (!q || `${sample.name} ${sample.description}`.toLowerCase().includes(q)),
  )

  return (
    <Page
      title="Sample library"
      eyebrow="Phishing Analyser"
      breadcrumbs={[{ label: 'Phishing Analyser', to: '/analyser' }, { label: 'Sample library' }]}
      lead="Synthetic, fictional emails for practising analysis. They use reserved example domains and documentation IP ranges and contain no real personal data."
    >
      <div className="stack">
        <Callout tone="info">
          All samples are invented for training. Any resemblance to real organisations is unintended; links in samples point to reserved or
          fictional domains and are never opened.
        </Callout>
        <div className="toolbar">
          <div className="field field--grow">
            <label className="field__label" htmlFor="sample-search">
              Search samples
            </label>
            <div className="search-input">
              <Search size={16} aria-hidden="true" />
              <input id="sample-search" type="search" className="input" value={query} onChange={event => setQuery(event.target.value)} />
            </div>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="sample-category">
              Category
            </label>
            <select id="sample-category" className="select" value={category} onChange={event => setCategory(event.target.value as SampleCategory | 'all')}>
              <option value="all">All categories</option>
              {categories.map(value => (
                <option key={value} value={value}>
                  {SAMPLE_CATEGORY_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="sample-difficulty">
              Difficulty
            </label>
            <select id="sample-difficulty" className="select" value={difficulty} onChange={event => setDifficulty(event.target.value as Difficulty | 'all')}>
              <option value="all">All levels</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
        </div>
        <p className="small muted" role="status" aria-live="polite">
          {visible.length} of {SAMPLES.length} samples
        </p>
        <ul className="grid grid--3 plain-list" aria-label="Samples">
          {visible.map(sample => (
            <li key={sample.id} className="card" style={{ display: 'flex', flexDirection: 'column' }}>
              <h2 style={{ fontSize: '1.1rem' }}>{sample.name}</h2>
              <div className="cluster">
                <span className="badge badge--info">{SAMPLE_CATEGORY_LABELS[sample.category]}</span>
                <DifficultyBadge difficulty={sample.difficulty} />
                {sample.headersOnly && <span className="badge">Headers only</span>}
              </div>
              <p className="small" style={{ flex: 1, marginTop: 'var(--space-2)' }}>
                {sample.description}
              </p>
              <details>
                <summary>Learning notes</summary>
                <ul>
                  {sample.explanation.map(note => <li key={note}>{note}</li>)}
                </ul>
              </details>
              <button type="button" className="button button--primary" onClick={() => navigate(`/analyser?sample=${encodeURIComponent(sample.id)}`)}>
                <Play size={16} aria-hidden="true" /> Analyse<span className="visually-hidden"> {sample.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {visible.length === 0 && <p>No samples match these filters.</p>}
      </div>
    </Page>
  )
}
