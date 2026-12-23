import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Eye, EyeOff, Play, ScanSearch } from 'lucide-react'
import { Page } from '../../components/Page'
import { RichText } from '../../components/RichText'
import { Callout } from '../../components/Callout'
import { QuizQuestionCard } from '../../components/Quiz'
import { DifficultyBadge } from '../../components/Badges'
import { ExternalLink } from '../../components/ExternalLink'
import { CASE_STUDIES, getCaseStudy } from '../../content/case-studies'
import { getSample } from '../../content/sample-emails'
import { MITRE_CAVEAT, MITRE_TECHNIQUES } from '../../core/mitre'
import type { CaseStudy, IncidentPhase } from '../../content/types'
import { NotFoundPage } from '../NotFoundPage'
import { SECTION_LABELS } from '../analyser/labels'
import { analyserHref } from '../learn/links'
import { TextList } from './LabPages'

const PHASE_LABELS: Record<IncidentPhase, string> = {
  triage: 'Triage',
  investigation: 'Investigation',
  containment: 'Containment',
  escalation: 'Escalation',
  reporting: 'Reporting',
}

const PHASE_BADGES: Record<IncidentPhase, string> = {
  triage: 'badge--info',
  investigation: 'badge--accent',
  containment: 'badge--warning',
  escalation: 'badge--danger',
  reporting: 'badge--success',
}

const SEVERITY_BADGES: Record<CaseStudy['severity']['level'], string> = {
  low: 'badge--success',
  medium: 'badge--info',
  high: 'badge--warning',
  critical: 'badge--danger',
}

export function CaseListPage() {
  return (
    <Page
      title="Case studies"
      eyebrow="SOC Training"
      breadcrumbs={[{ label: 'SOC Training', to: '/training' }, { label: 'Case studies' }]}
      lead="Realistic, fictional incidents worked from the initial alert through investigation, containment, escalation and reporting."
    >
      <ul className="grid grid--2 plain-list" aria-label="Case studies">
        {CASE_STUDIES.map(study => (
          <li key={study.id}>
            <Link to={`/training/cases/${study.id}`} className="card card-link" style={{ height: '100%' }}>
              <h2 style={{ fontSize: '1.15rem', margin: 0 }}>{study.title}</h2>
              <span className="cluster" style={{ marginTop: 'var(--space-2)' }}>
                <DifficultyBadge difficulty={study.difficulty} />
                <span className={`badge ${SEVERITY_BADGES[study.severity.level]}`}>Severity: {study.severity.level}</span>
              </span>
              <p className="small" style={{ margin: 'var(--space-2) 0 0' }}>
                {study.summary}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  )
}

function CaseStep({ step, index }: { step: CaseStudy['steps'][number]; index: number }) {
  const [notesOpen, setNotesOpen] = useState(false)
  const notesId = `case-step-${index}-notes`
  return (
    <li className="card">
      <div className="cluster">
        <span className={`badge phase ${PHASE_BADGES[step.phase]}`}>
          <span className="visually-hidden">Phase: </span>
          {PHASE_LABELS[step.phase]}
        </span>
        <h3 style={{ margin: 0 }}>
          Step {index + 1}: {step.title}
        </h3>
      </div>
      <p>
        <RichText text={step.instructions} />
      </p>
      {step.analyserSection && (
        <p className="small">
          <ScanSearch size={14} aria-hidden="true" /> Relevant analyser section: <Link to={analyserHref(step.analyserSection)}>{SECTION_LABELS[step.analyserSection]}</Link>
        </p>
      )}
      {step.question && <QuizQuestionCard question={step.question} allowReveal />}
      <div style={{ marginTop: 'var(--space-3)' }}>
        <button type="button" className="button button--ghost button--small" aria-expanded={notesOpen} aria-controls={notesId} onClick={() => setNotesOpen(open => !open)}>
          {notesOpen ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />} {notesOpen ? 'Hide analyst notes' : 'Reveal analyst notes'}
        </button>
        <div id={notesId} hidden={!notesOpen} className="callout callout--neutral" style={{ marginTop: 'var(--space-2)' }}>
          <strong>Analyst notes:</strong> <RichText text={step.analystNotes} />
        </div>
      </div>
    </li>
  )
}

export function CaseDetailPage() {
  const { id = '' } = useParams()
  return <CaseDetail key={id} id={id} />
}

function CaseDetail({ id }: { id: string }) {
  const study = getCaseStudy(id)
  const [showOutcome, setShowOutcome] = useState(false)
  if (!study) return <NotFoundPage />
  const techniques = MITRE_TECHNIQUES as Record<string, { url: string } | undefined>

  return (
    <Page
      title={study.title}
      eyebrow="Case study"
      breadcrumbs={[{ label: 'SOC Training', to: '/training' }, { label: 'Case studies', to: '/training/cases' }, { label: study.title }]}
      lead={study.summary}
    >
      <div className="stack">
        <div className="cluster">
          <DifficultyBadge difficulty={study.difficulty} />
          <span className="badge">Fictional scenario</span>
        </div>

        <div className="grid grid--2">
          <section aria-labelledby="case-alert" className="card card--accent">
            <h2 id="case-alert">Initial alert</h2>
            <dl className="dl">
              <div>
                <dt>Source</dt>
                <dd>{study.initialAlert.source}</dd>
              </div>
              <div>
                <dt>Reported by</dt>
                <dd>{study.initialAlert.reportedBy}</dd>
              </div>
            </dl>
            <blockquote>
              <RichText text={study.initialAlert.text} />
            </blockquote>
          </section>
          <section aria-labelledby="case-background" className="card">
            <h2 id="case-background">Background and objectives</h2>
            <p>
              <RichText text={study.background} />
            </p>
            <TextList items={study.objectives} />
          </section>
        </div>

        <section aria-labelledby="case-evidence" className="card">
          <h2 id="case-evidence">Evidence</h2>
          <ul className="plain-list stack stack--sm">
            {study.evidence.map((item, index) => {
              const sample = item.sampleId ? getSample(item.sampleId) : undefined
              return (
                <li key={index}>
                  <strong>{item.label}</strong> — <RichText text={item.description} />
                  {item.sampleId && (
                    <div>
                      <Link to={`/analyser?sample=${encodeURIComponent(item.sampleId)}`} className="button button--secondary button--small">
                        <Play size={14} aria-hidden="true" /> Analyse {sample ? sample.name : 'sample'}
                      </Link>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-labelledby="case-steps">
          <h2 id="case-steps">Investigation, step by step</h2>
          <ol className="plain-list stack">
            {study.steps.map((step, index) => (
              <CaseStep key={index} step={step} index={index} />
            ))}
          </ol>
        </section>

        <section aria-labelledby="case-outcome" className="card">
          <h2 id="case-outcome">Findings, response and final report</h2>
          {!showOutcome ? (
            <div className="stack stack--sm">
              <p>Work through the steps first, then reveal the expected outcome to compare with your own conclusions.</p>
              <div>
                <button type="button" className="button button--secondary" onClick={() => setShowOutcome(true)}>
                  <Eye size={16} aria-hidden="true" /> Reveal the outcome
                </button>
              </div>
            </div>
          ) : (
            <div className="stack">
              <div>
                <h3>Findings</h3>
                <TextList items={study.findings} />
              </div>
              <div>
                <h3>Possible false positives and benign explanations</h3>
                <TextList items={study.falsePositives} />
              </div>
              <div>
                <h3>Severity</h3>
                <p>
                  <span className={`badge ${SEVERITY_BADGES[study.severity.level]}`}>{study.severity.level}</span> <RichText text={study.severity.rationale} />
                </p>
              </div>
              <div className="grid grid--2">
                <div>
                  <h3>Containment</h3>
                  <TextList items={study.containment} ordered />
                </div>
                <div>
                  <h3>Escalation</h3>
                  <TextList items={study.escalation} ordered />
                </div>
              </div>
              <div>
                <h3>MITRE ATT&amp;CK mapping</h3>
                <p className="small muted">{MITRE_CAVEAT}</p>
                <div className="table-wrap" role="region" aria-label="MITRE ATT&CK mapping" tabIndex={0}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Technique</th>
                        <th scope="col">Justification</th>
                        <th scope="col">Confidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {study.mitre.map(item => {
                        const url = techniques[item.techniqueId]?.url
                        return (
                          <tr key={item.techniqueId}>
                            <th scope="row">
                              {url ? (
                                <ExternalLink href={url}>
                                  {item.techniqueId} {item.name}
                                </ExternalLink>
                              ) : (
                                `${item.techniqueId} ${item.name}`
                              )}
                            </th>
                            <td className="small">
                              <RichText text={item.justification} />
                            </td>
                            <td>{item.confidence}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="card card--compact">
                <h3 style={{ marginTop: 0 }}>Final report</h3>
                <p>
                  <RichText text={study.finalReport.summary} />
                </p>
                <h4>Timeline</h4>
                <TextList items={study.finalReport.timeline} ordered />
                <h4>Conclusion</h4>
                <p>
                  <RichText text={study.finalReport.conclusion} />
                </p>
                <h4>Actions</h4>
                <TextList items={study.finalReport.actions} />
              </div>
              <Callout tone="info">Every organisation has its own escalation and containment procedures; follow yours where they differ from this example.</Callout>
            </div>
          )}
        </section>
      </div>
    </Page>
  )
}
