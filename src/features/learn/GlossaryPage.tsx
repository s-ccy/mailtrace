import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useHashTarget } from '../../hooks/useHashTarget'
import { Page } from '../../components/Page'
import { RichText } from '../../components/RichText'
import { ReferenceLink } from '../../components/ExternalLink'
import { GLOSSARY, getGlossaryEntry } from '../../content/glossary'
import { getChapter } from '../../content/learning-paths'
import type { GlossaryCategory } from '../../content/types'
import { chapterHref } from './links'

export const GLOSSARY_CATEGORY_LABELS: Record<GlossaryCategory, string> = {
  email: 'Email',
  authentication: 'Authentication',
  networking: 'Networking',
  security: 'Security',
  soc: 'SOC operations',
  url: 'URLs and domains',
}

export function GlossaryPage() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<GlossaryCategory | 'all'>('all')
  const sorted = useMemo(() => [...GLOSSARY].sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' })), [])
  const q = query.trim().toLowerCase()
  const visible = sorted.filter(
    entry =>
      (category === 'all' || entry.category === category) &&
      (!q || [entry.term, ...entry.aliases, entry.plain, entry.technical ?? ''].join(' ').toLowerCase().includes(q)),
  )
  const letters = [...new Set(visible.map(entry => entry.term.charAt(0).toUpperCase()))]

  useHashTarget()

  return (
    <Page
      title="Glossary"
      eyebrow="Learning Centre"
      breadcrumbs={[{ label: 'Learning Centre', to: '/learn' }, { label: 'Glossary' }]}
      lead="Plain-language and technical definitions of the email, networking and security terms used throughout MailTrace."
    >
      <div className="stack">
        <div className="toolbar">
          <div className="field field--grow">
            <label className="field__label" htmlFor="glossary-search">
              Search the glossary
            </label>
            <div className="search-input">
              <Search size={16} aria-hidden="true" />
              <input id="glossary-search" type="search" className="input" value={query} onChange={event => setQuery(event.target.value)} />
            </div>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="glossary-category">
              Category
            </label>
            <select id="glossary-category" className="select" value={category} onChange={event => setCategory(event.target.value as GlossaryCategory | 'all')}>
              <option value="all">All categories</option>
              {(Object.keys(GLOSSARY_CATEGORY_LABELS) as GlossaryCategory[]).map(key => (
                <option key={key} value={key}>
                  {GLOSSARY_CATEGORY_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="small muted" role="status" aria-live="polite">
          {visible.length} of {GLOSSARY.length} terms
        </p>
        {letters.length > 1 && (
          <nav aria-label="Jump to letter" className="cluster no-print">
            {letters.map(letter => (
              <a
                key={letter}
                href={`#letter-${letter}`}
                className="button button--ghost button--small"
                onClick={event => {
                  event.preventDefault()
                  const target = document.getElementById(`letter-${letter}`)
                  target?.scrollIntoView({ block: 'start' })
                  target?.focus({ preventScroll: true })
                }}
              >
                {letter}
              </a>
            ))}
          </nav>
        )}
        {letters.map(letter => (
          <section key={letter} aria-labelledby={`letter-${letter}`}>
            <h2 id={`letter-${letter}`} tabIndex={-1}>
              {letter}
            </h2>
            <div className="stack stack--sm">
              {visible
                .filter(entry => entry.term.charAt(0).toUpperCase() === letter)
                .map(entry => (
                  <article key={entry.id} id={entry.id} tabIndex={-1} className="card card--compact" aria-labelledby={`${entry.id}-term`}>
                    <div className="cluster cluster--between">
                      <h3 id={`${entry.id}-term`} style={{ margin: 0 }}>
                        {entry.term}
                      </h3>
                      <span className="badge">{GLOSSARY_CATEGORY_LABELS[entry.category]}</span>
                    </div>
                    {entry.aliases.length > 0 && <p className="small muted">Also known as: {entry.aliases.join(', ')}</p>}
                    <p>
                      <RichText text={entry.plain} />
                    </p>
                    {entry.technical && (
                      <p className="small">
                        <strong>Technical detail:</strong> <RichText text={entry.technical} />
                      </p>
                    )}
                    <p className="small">
                      <strong>Example:</strong> <RichText text={entry.example} />
                    </p>
                    {entry.related.length > 0 && (
                      <p className="small">
                        <strong>Related terms:</strong>{' '}
                        {entry.related.map((id, i) => {
                          const related = getGlossaryEntry(id)
                          return (
                            <span key={id}>
                              {i > 0 && ', '}
                              {related ? <Link to={`/learn/glossary#${related.id}`}>{related.term}</Link> : id}
                            </span>
                          )
                        })}
                      </p>
                    )}
                    {entry.lessons.length > 0 && (
                      <p className="small">
                        <strong>Lessons:</strong>{' '}
                        {entry.lessons.map((lesson, i) => {
                          const chapter = getChapter(lesson.pathId, lesson.chapterId)
                          if (!chapter) return null
                          return (
                            <span key={`${lesson.pathId}-${lesson.chapterId}`}>
                              {i > 0 && ', '}
                              <Link to={chapterHref(lesson.pathId, lesson.chapterId)}>{chapter.title}</Link>
                            </span>
                          )
                        })}
                      </p>
                    )}
                    {entry.references.length > 0 && (
                      <p className="small">
                        <strong>References:</strong>{' '}
                        {entry.references.map((reference, i) => (
                          <span key={reference.url}>
                            {i > 0 && ', '}
                            <ReferenceLink href={reference.url} title={reference.title} />
                          </span>
                        ))}
                      </p>
                    )}
                  </article>
                ))}
            </div>
          </section>
        ))}
        {visible.length === 0 && <p>No terms match. Try a shorter search or a different category.</p>}
      </div>
    </Page>
  )
}
