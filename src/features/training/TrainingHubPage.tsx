import { Link } from 'react-router-dom'
import { ArrowLeftRight, BookOpenCheck, Briefcase, FlaskConical, Library, Signpost } from 'lucide-react'
import type { ReactNode } from 'react'
import { Page } from '../../components/Page'
import { ExternalLink } from '../../components/ExternalLink'
import { Callout } from '../../components/Callout'
import { LAB_SCENARIOS } from '../../content/laboratory'
import { CASE_STUDIES } from '../../content/case-studies'
import { GUIDED_STEPS } from '../../content/guided'
import { MITRE_CAVEAT, MITRE_TECHNIQUES } from '../../core/mitre'

function HubCard({ to, icon, title, children }: { to: string; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li>
      <Link to={to} className="card card-link" style={{ height: '100%' }}>
        <span className="cluster">
          {icon}
          <h2 style={{ fontSize: '1.15rem', margin: 0 }}>{title}</h2>
        </span>
        <p className="small" style={{ margin: 'var(--space-2) 0 0' }}>
          {children}
        </p>
      </Link>
    </li>
  )
}

export function TrainingHubPage() {
  return (
    <Page
      title="SOC Training"
      eyebrow="Practise"
      lead="Hands-on exercises that mirror the work of a security operations centre analyst, using fictional emails and the same analyser you use for real messages."
    >
      <div className="stack">
        <ul className="grid grid--3 plain-list">
          <HubCard to="/training/guided" icon={<Signpost size={20} aria-hidden="true" />} title="Guided investigation">
            A {GUIDED_STEPS.length}-step walkthrough. Answer each question correctly or reveal its answer to mark that step complete.
          </HubCard>
          <HubCard to="/training/lab" icon={<FlaskConical size={20} aria-hidden="true" />} title="Phishing laboratory">
            {LAB_SCENARIOS.length} scenarios. Investigate, answer questions, then compare with the expected findings.
          </HubCard>
          <HubCard to="/training/cases" icon={<Briefcase size={20} aria-hidden="true" />} title="Case studies">
            {CASE_STUDIES.length} incident walkthroughs from initial alert to containment, escalation and final report.
          </HubCard>
          <HubCard to="/analyser/compare" icon={<ArrowLeftRight size={20} aria-hidden="true" />} title="Header comparison">
            Compare a known-good message with a suspicious one side by side.
          </HubCard>
          <HubCard to="/analyser/samples" icon={<Library size={20} aria-hidden="true" />} title="Sample library">
            Inspect the fictional messages currently available in the sample library.
          </HubCard>
          <HubCard to="/learn/soc" icon={<BookOpenCheck size={20} aria-hidden="true" />} title="SOC learning path">
            The theory behind the exercises: headers, routing, authentication, triage and reporting.
          </HubCard>
        </ul>

        <section aria-labelledby="mitre-heading" className="card">
          <h2 id="mitre-heading">MITRE ATT&amp;CK techniques used in training</h2>
          <Callout tone="info">{MITRE_CAVEAT}</Callout>
          <div className="table-wrap" role="region" aria-label="MITRE ATT&CK techniques" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Technique</th>
                  <th scope="col">Description</th>
                </tr>
              </thead>
              <tbody>
                {Object.values(MITRE_TECHNIQUES).map(technique => (
                  <tr key={technique.id}>
                    <th scope="row">
                      <ExternalLink href={technique.url}>
                        {technique.id} {technique.name}
                      </ExternalLink>
                    </th>
                    <td className="small">{technique.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </Page>
  )
}
