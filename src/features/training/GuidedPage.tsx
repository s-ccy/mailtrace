import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CircleCheck, Play, ScanSearch } from 'lucide-react'
import { Page } from '../../components/Page'
import { RichText } from '../../components/RichText'
import { Disclosure } from '../../components/Disclosure'
import { Callout } from '../../components/Callout'
import { QuizQuestionCard, type QuestionOutcome } from '../../components/Quiz'
import { ProgressIndicator } from '../../components/ProgressIndicator'
import { GUIDED_SAMPLE_ID, GUIDED_STEPS } from '../../content/guided'
import { getSample } from '../../content/sample-emails'
import { useAnalysis } from '../../app/analysis/context'
import { SectionContent } from '../analyser/ResultsView'
import { SECTION_LABELS } from '../analyser/labels'
import { analyserHref } from '../learn/links'
import { TextList } from './LabPages'

export function GuidedPage() {
  const { session, analyseText, isBusy } = useAnalysis()
  const steps = [...GUIDED_STEPS].sort((a, b) => a.number - b.number)
  const [current, setCurrent] = useState(0)
  const [outcomes, setOutcomes] = useState<Record<string, QuestionOutcome>>({})
  const headingRef = useRef<HTMLHeadingElement>(null)
  const sample = getSample(GUIDED_SAMPLE_ID)
  const loaded = session.input?.sampleId === GUIDED_SAMPLE_ID && session.status === 'done' && session.result && session.message
  const step = steps[current]
  const resolved = (id: string) => {
    const outcome = outcomes[id]
    return !!outcome && (outcome.correct || outcome.revealed)
  }
  const doneCount = steps.filter(item => resolved(item.id)).length
  const complete = steps.length > 0 && doneCount === steps.length

  const goTo = (index: number) => {
    setCurrent(index)
    requestAnimationFrame(() => headingRef.current?.focus())
  }

  const loadSample = () => {
    if (sample) void analyseText(sample.raw, sample.name, sample.id)
  }

  if (!step) return null

  return (
    <Page
      title="Guided investigation"
      eyebrow="SOC Training"
      breadcrumbs={[{ label: 'SOC Training', to: '/training' }, { label: 'Guided investigation' }]}
      lead={`Work through a complete investigation of a fictional suspicious email in ${steps.length} steps. A step counts as done only when you answer its question correctly or choose to reveal the answer.`}
    >
      <div className="stack">
        <div className="card card--compact">
          <ProgressIndicator label="Guided investigation progress" stage="Steps completed" processed={doneCount} total={steps.length} />
        </div>

        {!loaded && (
          <Callout tone="info" title="Load the investigation sample">
            <p>
              The steps refer to the analysis of <strong>{sample?.name ?? GUIDED_SAMPLE_ID}</strong>, a fictional email. Load it to see the relevant analyser
              output inline at each step.
            </p>
            <button type="button" className="button button--primary" onClick={loadSample} disabled={isBusy || !sample}>
              <Play size={16} aria-hidden="true" /> {isBusy ? 'Analysing…' : 'Load and analyse the sample'}
            </button>
          </Callout>
        )}

        {complete && (
          <Callout tone="success" title="Investigation complete" role="status">
            You have answered all {steps.length} questions. Review any step again at any time, or continue with the{' '}
            <Link to="/training/lab">phishing laboratory</Link>.
          </Callout>
        )}

        <div className="split split--sidebar-left">
          <nav aria-label="Investigation steps" className="card card--compact">
            <ol className="steps">
              {steps.map((item, index) => {
                const done = resolved(item.id)
                return (
                  <li key={item.id}>
                    <button type="button" className="steps__button" aria-current={index === current ? 'step' : undefined} onClick={() => goTo(index)}>
                      <span className="steps__number" data-done={done}>
                        {done ? <CircleCheck size={14} aria-hidden="true" /> : item.number}
                      </span>
                      <span>
                        {item.title}
                        <span className="visually-hidden">{done ? ' (done)' : ' (not done)'}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </nav>

          <article className="stack" aria-labelledby="guided-step-heading">
            <div className="card">
              <p className="kicker">
                Step {step.number} of {steps.length}
              </p>
              <h2 id="guided-step-heading" ref={headingRef} tabIndex={-1}>
                {step.title}
              </h2>
              <h3>What to investigate</h3>
              <TextList items={step.whatToInvestigate} />
              <h3>Why it matters</h3>
              <p>
                <RichText text={step.whyItMatters} />
              </p>
              {step.examples.length > 0 && (
                <>
                  <h3>Examples</h3>
                  <TextList items={step.examples} />
                </>
              )}
              <p>
                <Link to={loaded ? analyserHref(step.analyserSection) : analyserHref(step.analyserSection, GUIDED_SAMPLE_ID)} className="button button--secondary">
                  <ScanSearch size={16} aria-hidden="true" /> Open {SECTION_LABELS[step.analyserSection]} in the analyser
                </Link>
              </p>
            </div>

            {loaded && session.result && session.message && (
              <div className="card card--compact">
                <Disclosure key={step.id} summary={`Show the ${SECTION_LABELS[step.analyserSection]} section here`} headingLevel={3}>
                  <SectionContent section={step.analyserSection} result={session.result} message={session.message} />
                </Disclosure>
              </div>
            )}

            <section className="card" aria-labelledby="guided-question-heading">
              <h3 id="guided-question-heading">Check your understanding</h3>
              {resolved(step.id) && (
                <p className="small" style={{ color: 'var(--success)' }}>
                  <CircleCheck size={14} aria-hidden="true" /> {outcomes[step.id]?.correct ? 'Answered correctly.' : 'Answer revealed.'} You can try again below.
                </p>
              )}
              <QuizQuestionCard
                key={step.id}
                question={step.question}
                allowReveal
                onOutcome={outcome =>
                  setOutcomes(currentOutcomes => {
                    const previous = currentOutcomes[step.id]
                    if (previous && (previous.correct || previous.revealed) && !outcome.correct && !outcome.revealed) return currentOutcomes
                    return { ...currentOutcomes, [step.id]: outcome }
                  })
                }
              />
            </section>

            <div className="cluster cluster--between">
              <button type="button" className="button button--secondary" disabled={current === 0} onClick={() => goTo(current - 1)}>
                <ArrowLeft size={16} aria-hidden="true" /> Previous step
              </button>
              <button type="button" className="button button--primary" disabled={current === steps.length - 1} onClick={() => goTo(current + 1)}>
                Next step <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </article>
        </div>
      </div>
    </Page>
  )
}
