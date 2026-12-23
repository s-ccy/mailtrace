import { Link, useParams } from 'react-router-dom'
import { CircleCheck, Clock } from 'lucide-react'
import { Page } from '../../components/Page'
import { DifficultyBadge } from '../../components/Badges'
import { getPath } from '../../content/learning-paths'
import { useProgress } from '../../app/settings/context'
import { NotFoundPage } from '../NotFoundPage'
import { PathProgress, ProgressTrackingNote } from './PathProgress'
import { chapterHref } from './links'
import { RfcText } from '../../components/RfcText'

export function PathPage() {
  const { pathId = '' } = useParams()
  const path = getPath(pathId)
  const { tracking, isComplete } = useProgress()
  if (!path) return <NotFoundPage />

  return (
    <Page
      title={path.title}
      eyebrow="Learning path"
      breadcrumbs={[{ label: 'Learning Centre', to: '/learn' }, { label: path.title }]}
      lead={path.description}
    >
      <div className="stack">
        <div className="cluster">
          <DifficultyBadge difficulty={path.difficulty} />
          <span className="small muted">
            <strong>Audience:</strong> {path.audience}
          </span>
        </div>
        <PathProgress path={path} />
        <ProgressTrackingNote />
        {path.chapters.length === 0 && <p>No chapters are available for this path yet.</p>}
        <ol className="plain-list stack stack--sm" aria-label="Chapters">
          {path.chapters.map(chapter => {
            const done = tracking && isComplete(chapter.id)
            return (
              <li key={chapter.id} className="card card--compact">
                <div className="cluster cluster--between">
                  <h2 style={{ fontSize: '1.1rem', margin: 0 }}>
                    <Link to={chapterHref(path.id, chapter.id)}>
                      {chapter.number}. {chapter.title}
                    </Link>
                  </h2>
                  <div className="cluster small muted">
                    <span className="cluster">
                      <Clock size={14} aria-hidden="true" /> {chapter.estimatedMinutes} min
                    </span>
                    <DifficultyBadge difficulty={chapter.difficulty} />
                    {done && (
                      <span className="badge badge--success">
                        <CircleCheck size={14} aria-hidden="true" /> Completed
                      </span>
                    )}
                  </div>
                </div>
                <p className="small" style={{ margin: 'var(--space-1) 0 0' }}>
                  <RfcText text={chapter.summary} />
                </p>
              </li>
            )
          })}
        </ol>
      </div>
    </Page>
  )
}
