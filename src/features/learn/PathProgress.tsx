import { Link } from 'react-router-dom'
import type { LearningPath } from '../../content/types'
import { useProgress } from '../../app/settings/context'

/** Completion meter for a path. Shows nothing when progress tracking is off. */
export function PathProgress({ path }: { path: LearningPath }) {
  const { tracking, isComplete } = useProgress()
  if (!tracking) return null
  const total = path.chapters.length
  const done = path.chapters.filter(chapter => isComplete(chapter.id)).length
  const percent = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="meter">
      <div className="progress" role="progressbar" aria-label={`${path.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${done} of ${total} chapters complete`}>
        <div className="progress__bar" style={{ width: `${percent}%` }} />
      </div>
      <span>
        {done}/{total}
      </span>
    </div>
  )
}

export function ProgressTrackingNote() {
  const { tracking } = useProgress()
  if (tracking) return null
  return (
    <p className="small muted">
      Progress tracking is off, so nothing about your learning is stored. You can opt in under <Link to="/settings#progress">Settings</Link>.
    </p>
  )
}
