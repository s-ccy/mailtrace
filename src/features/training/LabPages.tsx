import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Eye, Play } from 'lucide-react'
import { Page } from '../../components/Page'
import { RichText } from '../../components/RichText'
import { Disclosure } from '../../components/Disclosure'
import { Callout } from '../../components/Callout'
import { Quiz } from '../../components/Quiz'
import { DifficultyBadge } from '../../components/Badges'
import { LAB_SCENARIOS, getLabScenario } from '../../content/laboratory'
import { getSample } from '../../content/sample-emails'
import { NotFoundPage } from '../NotFoundPage'

export function TextList({ items, ordered }: { items: string[]; ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul'
  return (
    <List>
      {items.map((item, index) => (
        <li key={index}>
          <RichText text={item} />
        </li>
      ))}
    </List>
  )
}

export function LabListPage() {
  const scenarios = [...LAB_SCENARIOS].sort((a, b) => a.number - b.number)
  return (
    <Page
      title="Phishing laboratory"
      eyebrow="SOC Training"
      breadcrumbs={[{ label: 'SOC Training', to: '/training' }, { label: 'Phishing laboratory' }]}
      lead="Each scenario gives you a fictional email, a background story and tasks. Investigate in the analyser, answer the questions, then compare your conclusions with the expected findings."
    >
      <ol className="grid grid--3 plain-list" aria-label="Laboratory scenarios">
        {scenarios.map(scenario => (
          <li key={scenario.id}>
            <Link to={`/training/lab/${scenario.id}`} className="card card-link" style={{ height: '100%' }}>
              <span className="kicker">Scenario {scenario.number}</span>
              <h2 style={{ fontSize: '1.1rem', margin: 'var(--space-1) 0' }}>{scenario.title}</h2>
              <DifficultyBadge difficulty={scenario.difficulty} />
              <p className="small" style={{ margin: 'var(--space-2) 0 0' }}>
                {scenario.objectives[0]}
              </p>
            </Link>
          </li>
        ))}
      </ol>
    </Page>
  )
}

export function LabDetailPage() {
  const { id = '' } = useParams()
  return <LabDetail key={id} id={id} />
}

function LabDetail({ id }: { id: string }) {
  const navigate = useNavigate()
  const scenario = getLabScenario(id)
  const [tasksDone, setTasksDone] = useState<Record<number, boolean>>({})
  const [attempted, setAttempted] = useState(false)
  const [revealed, setRevealed] = useState(false)
  if (!scenario) return <NotFoundPage />
  const sample = getSample(scenario.sampleId)
  const completedTasks = Object.values(tasksDone).filter(Boolean).length
  const showAnswers = attempted || revealed
  const sorted = [...LAB_SCENARIOS].sort((a, b) => a.number - b.number)
  const position = sorted.findIndex(item => item.id === scenario.id)
  const next = sorted[position + 1]

  return (
    <Page
      key={scenario.id}
      title={`Scenario ${scenario.number}: ${scenario.title}`}
      eyebrow={`Laboratory scenario ${scenario.number}`}
      heading={scenario.title}
      breadcrumbs={[{ label: 'SOC Training', to: '/training' }, { label: 'Phishing laboratory', to: '/training/lab' }, { label: scenario.title }]}
    >
      <div className="split">
        <div className="stack">
          <section aria-labelledby="lab-background" className="card">
            <h2 id="lab-background">Background</h2>
            <p>
              <RichText text={scenario.background} />
            </p>
            <h3>Objectives</h3>
            <TextList items={scenario.objectives} />
          </section>

          <section aria-labelledby="lab-tasks" className="card">
            <h2 id="lab-tasks">Investigation tasks</h2>
            <p className="small muted">Tick tasks as you complete them. Ticks are kept only for this visit.</p>
            <ul className="plain-list stack stack--sm">
              {scenario.tasks.map((task, index) => (
                <li key={index}>
                  <label className="checkbox">
                    <input type="checkbox" checked={!!tasksDone[index]} onChange={event => setTasksDone(current => ({ ...current, [index]: event.target.checked }))} />
                    <span>
                      <RichText text={task} />
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="small" role="status" aria-live="polite">
              {completedTasks} of {scenario.tasks.length} tasks ticked
            </p>
            <Disclosure summary="Hint: indicators worth checking">
              <TextList items={scenario.indicators} />
            </Disclosure>
          </section>

          <section aria-labelledby="lab-questions" className="card">
            <h2 id="lab-questions">Questions</h2>
            <Quiz key={scenario.id} questions={scenario.questions} allowReveal onOutcome={() => setAttempted(true)} />
          </section>

          <section aria-labelledby="lab-answers" className="card">
            <h2 id="lab-answers">Expected findings and interpretation</h2>
            {!showAnswers ? (
              <div className="stack stack--sm">
                <p>Answer at least one question first, or reveal the expected findings if you want to study the solution directly.</p>
                <div>
                  <button type="button" className="button button--secondary" onClick={() => setRevealed(true)}>
                    <Eye size={16} aria-hidden="true" /> Reveal expected findings
                  </button>
                </div>
              </div>
            ) : (
              <div className="stack">
                <div>
                  <h3>Correct findings</h3>
                  <TextList items={scenario.correctFindings} />
                </div>
                <div>
                  <h3>Interpretation</h3>
                  {scenario.interpretation.map((paragraph, index) => (
                    <p key={index}>
                      <RichText text={paragraph} />
                    </p>
                  ))}
                </div>
                <div>
                  <h3>Common mistakes</h3>
                  <TextList items={scenario.commonMistakes} />
                </div>
                <div>
                  <h3>Recommended next steps</h3>
                  <TextList items={scenario.recommendedSteps} ordered />
                </div>
              </div>
            )}
          </section>
        </div>

        <aside aria-label="Scenario details" className="stack">
          <div className="card">
            <h2 style={{ fontSize: '1.1rem' }}>Scenario details</h2>
            <DifficultyBadge difficulty={scenario.difficulty} />
            {sample && (
              <p className="small">
                <strong>Sample:</strong> {sample.name} (fictional)
              </p>
            )}
            <button type="button" className="button button--primary" onClick={() => navigate(`/analyser?sample=${encodeURIComponent(scenario.sampleId)}`)}>
              <Play size={16} aria-hidden="true" /> Load sample in analyser
            </button>
            <p className="small muted">Your task ticks on this page are lost when you leave it.</p>
          </div>
          <Callout tone="info">All people, organisations and domains in this scenario are fictional.</Callout>
          {next && (
            <Link to={`/training/lab/${next.id}`} className="card card-link">
              <span className="kicker">Next scenario</span>
              <span style={{ display: 'block' }}>
                {next.number}. {next.title}
              </span>
            </Link>
          )}
        </aside>
      </div>
    </Page>
  )
}
