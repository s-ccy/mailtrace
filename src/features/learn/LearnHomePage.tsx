import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Search } from 'lucide-react'
import { Page } from '../../components/Page'
import { DifficultyBadge } from '../../components/Badges'
import { LEARNING_PATHS, ALL_CHAPTERS } from '../../content/learning-paths'
import { GLOSSARY } from '../../content/glossary'
import { PathProgress, ProgressTrackingNote } from './PathProgress'
import { chapterHref } from './links'
import { RfcText } from '../../components/RfcText'

interface SearchHit {
  key: string
  kind: 'Chapter' | 'Glossary'
  title: string
  detail: string
  to: string
}

export function searchLearning(query: string): SearchHit[] {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []
  const hits: SearchHit[] = []
  for (const chapter of ALL_CHAPTERS) {
    const haystack = [chapter.title, chapter.summary, ...chapter.keyTerms.map(term => `${term.term} ${term.definition}`)].join(' ').toLowerCase()
    if (haystack.includes(q)) {
      hits.push({ key: `c-${chapter.pathId}-${chapter.id}`, kind: 'Chapter', title: `${chapter.number}. ${chapter.title}`, detail: chapter.summary, to: chapterHref(chapter.pathId, chapter.id) })
    }
  }
  for (const entry of GLOSSARY) {
    const haystack = [entry.term, ...entry.aliases, entry.plain].join(' ').toLowerCase()
    if (haystack.includes(q)) {
      hits.push({ key: `g-${entry.id}`, kind: 'Glossary', title: entry.term, detail: entry.plain, to: `/learn/glossary#${entry.id}` })
    }
  }
  return hits
}

export function LearnHomePage() {
  const [query, setQuery] = useState('')
  const hits = useMemo(() => searchLearning(query), [query])

  return (
    <Page
      title="Learning Centre"
      eyebrow="Learn"
      lead="Explore the available offline lessons, from cybersecurity foundations to SOC email forensics. Some chapters and exercise samples are not yet available."
      actions={
        <Link to="/learn/glossary" className="button button--secondary">
          <BookOpen size={16} aria-hidden="true" /> Glossary
        </Link>
      }
    >
      <div className="stack">
        <section aria-labelledby="learn-search-heading" className="card">
          <h2 id="learn-search-heading" style={{ fontSize: '1.15rem' }}>
            Search lessons and glossary
          </h2>
          <div className="field">
            <label className="field__label" htmlFor="learn-search">
              Search term
            </label>
            <div className="search-input">
              <Search size={16} aria-hidden="true" />
              <input id="learn-search" type="search" className="input" value={query} onChange={event => setQuery(event.target.value)} placeholder="For example: DMARC, Received, lookalike" />
            </div>
          </div>
          <p className="small muted" role="status" aria-live="polite">
            {query.trim().length >= 2 ? `${hits.length} result${hits.length === 1 ? '' : 's'}` : ''}
          </p>
          {hits.length > 0 && (
            <ul className="plain-list stack stack--sm">
              {hits.slice(0, 40).map(hit => (
                <li key={hit.key}>
                  <span className="badge">{hit.kind}</span> <Link to={hit.to}>{hit.title}</Link>
                  <div className="small muted"><RfcText text={hit.detail} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <ProgressTrackingNote />

        <ul className="grid grid--3 plain-list" aria-label="Learning paths">
          {LEARNING_PATHS.map(path => (
            <li key={path.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', margin: '0' }}>
              <h2 style={{ fontSize: '1.2rem' }}>
                <Link to={`/learn/${path.id}`}>{path.title}</Link>
              </h2>
              <div className="cluster">
                <DifficultyBadge difficulty={path.difficulty} />
                <span className="badge">{path.chapters.length} chapters</span>
              </div>
              <p className="small" style={{ flex: 1 }}>
                {path.description}
              </p>
              <p className="small muted">
                <strong>Audience:</strong> {path.audience}
              </p>
              <PathProgress path={path} />
            </li>
          ))}
        </ul>
      </div>
    </Page>
  )
}
