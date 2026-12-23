import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CircleCheck, Clock, Eye, EyeOff, ScanSearch } from 'lucide-react'
import { Page } from '../../components/Page'
import { RichText } from '../../components/RichText'
import { ContentBlocks } from '../../components/ContentBlocks'
import { Disclosure } from '../../components/Disclosure'
import { Callout } from '../../components/Callout'
import { Quiz } from '../../components/Quiz'
import { DifficultyBadge } from '../../components/Badges'
import { ReferenceLink } from '../../components/ExternalLink'
import { RfcLink, RfcText, splitRfcReferences } from '../../components/RfcText'
import { getPath } from '../../content/learning-paths'
import { getSample } from '../../content/sample-emails'
import type { Chapter } from '../../content/types'
import { useProgress } from '../../app/settings/context'
import { NotFoundPage } from '../NotFoundPage'
import { AnalyserLinkCard, analyserHref, chapterHref } from './links'
import { useHashTarget } from '../../hooks/useHashTarget'

function CompletionControl({ chapter }: { chapter: Chapter }) {
  const { tracking, isComplete, setComplete } = useProgress()
  const [status, setStatus] = useState('')
  if (!tracking) {
    return (
      <Callout tone="info" title="Progress tracking is off">
        Nothing about your learning is stored. To keep a record of completed chapters on this device, opt in under{' '}
        <Link to="/settings#progress">Settings</Link>.
      </Callout>
    )
  }
  const done = isComplete(chapter.id)
  return (
    <div className="cluster">
      <button
        type="button"
        className={`button ${done ? 'button--secondary' : 'button--primary'}`}
        aria-pressed={done}
        onClick={() => {
          setComplete(chapter.id, !done)
          setStatus(done ? 'Chapter marked as not complete.' : 'Chapter marked as complete.')
        }}
      >
        <CircleCheck size={16} aria-hidden="true" /> {done ? 'Completed — mark as not complete' : 'Mark as complete'}
      </button>
      <span role="status" aria-live="polite" className="small">
        {status}
      </span>
    </div>
  )
}

function Exercise({ chapter }: { chapter: Chapter }) {
  const [showSolution, setShowSolution] = useState(false)
  const { exercise } = chapter
  return (
    <section aria-labelledby="exercise" className="card card--accent">
      <h2 id="exercise">Exercise: <RfcText text={exercise.title} /></h2>
      <p>
        <RichText text={exercise.scenario} />
      </p>
      <ol>
        {exercise.tasks.map((task, index) => (
          <li key={index}>
            <RichText text={task} />
          </li>
        ))}
      </ol>
      <div className="cluster">
        {exercise.analyserLink && (!exercise.analyserLink.sampleId || getSample(exercise.analyserLink.sampleId)) && (
          <Link className="button button--secondary" to={analyserHref(exercise.analyserLink.section, exercise.analyserLink.sampleId)}>
            <ScanSearch size={16} aria-hidden="true" /> Open in analyser
            <span className="visually-hidden">: {exercise.analyserLink.label}</span>
          </Link>
        )}
        {exercise.analyserLink?.sampleId && !getSample(exercise.analyserLink.sampleId) && (
          <span className="small muted">The exercise sample is not available yet.</span>
        )}
        <button type="button" className="button button--ghost" aria-expanded={showSolution} aria-controls="exercise-solution" onClick={() => setShowSolution(value => !value)}>
          {showSolution ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />} {showSolution ? 'Hide solution' : 'Reveal solution'}
        </button>
      </div>
      <div id="exercise-solution" hidden={!showSolution}>
        <h3>Suggested solution</h3>
        <ol>
          {exercise.solution.map((step, index) => (
            <li key={index}>
              <RichText text={step} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export function ChapterPage() {
  const { pathId = '', chapterId = '' } = useParams()
  const { hash } = useLocation()
  const path = getPath(pathId)
  const index = path?.chapters.findIndex(chapter => chapter.id === chapterId) ?? -1
  const chapter = path && index >= 0 ? path.chapters[index] : undefined
  useHashTarget(Boolean(chapter))
  if (!path || !chapter) return <NotFoundPage />
  const previous = index > 0 ? path.chapters[index - 1] : undefined
  const next = index < path.chapters.length - 1 ? path.chapters[index + 1] : undefined
  const advancedCount = chapter.sections.filter(section => section.level === 'advanced').length

  const toc = [
    { id: 'introduction', label: 'Introduction' },
    ...chapter.sections.map(section => ({ id: `section-${section.id}`, label: section.level === 'advanced' ? `${section.title} (advanced)` : section.title })),
    { id: 'key-terms', label: 'Key terms' },
    { id: 'misconceptions', label: 'Common misconceptions' },
    { id: 'exercise', label: 'Exercise' },
    { id: 'quiz', label: 'Quiz' },
    { id: 'summary', label: 'Summary' },
    { id: 'references', label: 'References' },
  ]

  return (
    <Page
      key={chapter.id}
      title={`${chapter.title} — ${path.title}`}
      heading={`${chapter.number}. ${chapter.title}`}
      eyebrow={path.title}
      breadcrumbs={[{ label: 'Learning Centre', to: '/learn' }, { label: path.title, to: `/learn/${path.id}` }, { label: chapter.title }]}
      lead={chapter.summary}
    >
      <div className="cluster small muted" style={{ marginBottom: 'var(--space-4)' }}>
        <DifficultyBadge difficulty={chapter.difficulty} />
        <span className="cluster">
          <Clock size={14} aria-hidden="true" /> About {chapter.estimatedMinutes} minutes
        </span>
        <span>
          <strong>Audience:</strong> {chapter.audience}
        </span>
      </div>

      <div className="split split--sidebar-left">
        <aside aria-label="Chapter contents" className="no-print">
          <nav className="toc card card--compact" aria-label="On this page">
            <h2 style={{ fontSize: '1rem', margin: 0 }}>On this page</h2>
            <ol>
              {toc.map(item => (
                <li key={item.id}>
                  {splitRfcReferences(item.label).map((part, index) =>
                    part.number ? <RfcLink key={index} number={part.number}>{part.text}</RfcLink> : part.text.trim() ? (
                      <a key={index} href={`#${item.id}`} onClick={event => {
                        event.preventDefault()
                        const target = document.getElementById(item.id)
                        target?.scrollIntoView({ block: 'start' })
                        target?.focus({ preventScroll: true })
                      }}>{part.text}</a>
                    ) : part.text,
                  )}
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <article className="prose stack" aria-labelledby="page-heading">
          <section aria-labelledby="introduction">
            <h2 id="introduction" tabIndex={-1}>
              Introduction
            </h2>
            {chapter.introduction.map((paragraph, i) => (
              <p key={i}>
                <RichText text={paragraph} />
              </p>
            ))}
            <div className="grid grid--2">
              <div className="card card--compact">
                <h3 style={{ marginTop: 0 }}>Learning objectives</h3>
                <ul>
                  {chapter.objectives.map((objective, i) => (
                    <li key={i}>
                      <RichText text={objective} />
                    </li>
                  ))}
                </ul>
              </div>
              <div className="card card--compact">
                <h3 style={{ marginTop: 0 }}>Prerequisites</h3>
                {chapter.prerequisites.length ? (
                  <ul>
                    {chapter.prerequisites.map((item, i) => (
                      <li key={i}>
                        <RichText text={item} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>None — this chapter is a good starting point.</p>
                )}
              </div>
            </div>
          </section>

          {advancedCount > 0 && (
            <p className="small muted">
              This chapter has {advancedCount} advanced section{advancedCount === 1 ? '' : 's'}. Use “Show advanced detail” to expand them when you are ready.
            </p>
          )}

          {chapter.sections.map(section =>
            section.level === 'advanced' ? (
              <section key={section.id} aria-labelledby={`section-${section.id}`} className="card card--compact">
                <h2 id={`section-${section.id}`} tabIndex={-1} style={{ marginTop: 0 }}>
                  <RfcText text={section.title} /> <span className="badge badge--accent">Advanced</span>
                </h2>
                <Disclosure key={`${section.id}-${hash}`} summary="Show advanced detail" defaultOpen={hash === `#section-${section.id}`}>
                  <ContentBlocks blocks={section.blocks} subheadingLevel={3} />
                </Disclosure>
              </section>
            ) : (
              <section key={section.id} aria-labelledby={`section-${section.id}`}>
                <h2 id={`section-${section.id}`} tabIndex={-1}>
                  <RfcText text={section.title} />
                </h2>
                <ContentBlocks blocks={section.blocks} subheadingLevel={3} />
              </section>
            ),
          )}

          <section aria-labelledby="key-terms">
            <h2 id="key-terms" tabIndex={-1}>
              Key terms
            </h2>
            <dl className="dl key-terms-list">
              {chapter.keyTerms.map(term => (
                <div key={term.term} className="key-terms-list-item">
                  <dt>{term.glossaryId ? <Link to={`/learn/glossary#${term.glossaryId}`}>{term.term}</Link> : term.term}</dt>
                  <dd>
                    <RichText text={term.definition} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="misconceptions">
            <h2 id="misconceptions" tabIndex={-1}>
              Common misconceptions
            </h2>
            <ul className="plain-list stack stack--sm">
              {chapter.misconceptions.map((item, i) => (
                <li key={i} className="card card--compact">
                  <p style={{ margin: 0 }}>
                    <strong>Misconception:</strong> <RichText text={item.misconception} />
                  </p>
                  <p style={{ margin: 'var(--space-1) 0 0' }}>
                    <strong>In reality:</strong> <RichText text={item.correction} />
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <Exercise key={`exercise-${chapter.id}`} chapter={chapter} />

          <section aria-labelledby="quiz">
            <h2 id="quiz" tabIndex={-1}>
              Quiz
            </h2>
            <p className="small muted">Every option has an explanation, shown after you check your answer. Answers are not stored.</p>
            <Quiz key={chapter.id} questions={chapter.quiz} />
          </section>

          <section aria-labelledby="summary">
            <h2 id="summary" tabIndex={-1}>
              Summary
            </h2>
            <ul>
              {chapter.summaryPoints.map((point, i) => (
                <li key={i}>
                  <RichText text={point} />
                </li>
              ))}
            </ul>
            {chapter.analyserLinks.length > 0 && (
              <>
                <h3>Practise in the analyser</h3>
                <ul className="grid grid--2 plain-list">
                  {chapter.analyserLinks.map((link, i) => (
                    <AnalyserLinkCard key={i} link={link} />
                  ))}
                </ul>
              </>
            )}
          </section>

          <section aria-labelledby="references">
            <h2 id="references" tabIndex={-1}>
              References
            </h2>
            <ul>
              {chapter.references.map(reference => (
                <li key={reference.url}>
                  <ReferenceLink href={reference.url} title={reference.title} /> <span className="small muted">— {reference.publisher}</span>
                  {reference.note && <div className="small muted"><RfcText text={reference.note} /></div>}
                </li>
              ))}
            </ul>
          </section>

          <CompletionControl key={`completion-${chapter.id}`} chapter={chapter} />

          <nav className="chapter-nav no-print" aria-label="Chapter navigation">
            {previous ? (
              <Link to={chapterHref(path.id, previous.id)}>
                <span className="small muted cluster">
                  <ArrowLeft size={14} aria-hidden="true" /> Previous
                </span>
                {previous.number}. {previous.title}
              </Link>
            ) : (
              <Link to={`/learn/${path.id}`}>
                <span className="small muted cluster">
                  <ArrowLeft size={14} aria-hidden="true" /> Back
                </span>
                All chapters in this path
              </Link>
            )}
            {next ? (
              <Link to={chapterHref(path.id, next.id)} className="chapter-nav__next">
                <span className="small muted">
                  Next <ArrowRight size={14} aria-hidden="true" />
                </span>
                <br />
                {next.number}. {next.title}
              </Link>
            ) : (
              <Link to="/learn" className="chapter-nav__next">
                <span className="small muted">
                  Finished <ArrowRight size={14} aria-hidden="true" />
                </span>
                <br />
                Back to the Learning Centre
              </Link>
            )}
          </nav>
        </article>
      </div>
    </Page>
  )
}
