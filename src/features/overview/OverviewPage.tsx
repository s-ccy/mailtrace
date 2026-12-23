import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, BookOpen, ClipboardPaste, FlaskConical, GraduationCap, KeyRound, Library, Link as LinkIcon,
  ListChecks, Lock, Route as RouteIcon, ScanSearch, ShieldCheck, Upload, UserCheck,
} from 'lucide-react'
import { Page } from '../../components/Page'
import { Callout } from '../../components/Callout'
import { BrandMark } from '../../app/layout/BrandMark'

const SupportMatrix = lazy(async () => ({ default: (await import('../../components/SupportMatrix')).SupportMatrix }))

const FEATURES = [
  { icon: ScanSearch, title: 'Header Inspector', text: 'Every important header field shown raw, decoded and parsed, with its purpose, anomalies and why it matters.' },
  { icon: RouteIcon, title: 'Routing analysis', text: 'Received hops in original and chronological order, a route diagram with a configurable trust boundary, and delay and IP checks.' },
  { icon: KeyRound, title: 'Authentication with provenance', text: 'SPF, DKIM, DMARC and ARC results clearly labelled as reported, independently verified, inferred or unavailable.' },
  { icon: UserCheck, title: 'Sender identity', text: 'From, Sender, Reply-To, Return-Path and authenticated domains compared, with legitimate explanations for differences.' },
  { icon: LinkIcon, title: 'URL analysis', text: 'Links extracted without ever being visited: punycode, lookalikes, shorteners, IP hosts and anchor-text mismatches.' },
  { icon: ListChecks, title: 'Evidence-based findings', text: 'Deterministic, documented rules with evidence, confidence, limitations, recommended actions and careful MITRE ATT&CK mapping.' },
]

export function OverviewPage() {
  return (
    <Page
      title=""
      customHeader={headingRef => (
        <section className="hero" aria-labelledby="page-heading">
          <h1 ref={headingRef} tabIndex={-1} id="page-heading">
            <span className="cluster" style={{ marginBottom: 'var(--space-2)' }}>
              <span style={{ color: '#67e8f9', verticalAlign: 'middle', lineHeight: '1' }}><BrandMark size={36} /></span>
              MailTrace
            </span>
          </h1>
          <p className="hero__tagline">Trace the Message. Understand the Threat.</p>
          <p className="hero__lead">
            A privacy-first email investigation and cybersecurity education tool. Inspect headers, routing, authentication,
            sender identity and links of a suspicious email — and learn how security analysts reason about the evidence.
          </p>
          <div className="cluster" style={{ marginTop: 'var(--space-4)' }}>
            <Link to="/analyser" className="button button--primary">
              <Upload size={18} aria-hidden="true" /> Analyse an email file
            </Link>
            <Link to="/analyser?mode=paste" className="button button--secondary">
              <ClipboardPaste size={18} aria-hidden="true" /> Paste raw headers
            </Link>
            <Link to="/analyser/samples" className="button button--secondary">
              <Library size={18} aria-hidden="true" /> Open sample library
            </Link>
          </div>
        </section>
      )}
    >
      <div className="stack" style={{ gap: 'var(--space-5)' }}>
        <section className="card card--accent" aria-labelledby="privacy-heading">
          <div className="card__icon">
            <Lock size={22} aria-hidden="true" />
          </div>
          <h2 id="privacy-heading">Your emails stay on your device</h2>
          <ul>
            <li>Files and pasted headers are processed locally in your browser or app. Nothing is uploaded and there is no server.</li>
            <li>Imported emails, headers and reports are kept in memory only and cleared when you reset or close MailTrace.</li>
            <li>Links found in emails are never opened or fetched automatically. Remote images are never loaded.</li>
            <li>
              Online DNS verification is <strong>off by default</strong>. If you enable it in <Link to="/settings">Settings</Link>, only DNS
              names (such as <code>selector._domainkey.example.com</code>) are sent to the DNS-over-HTTPS provider you choose.
            </li>
          </ul>
        </section>

        <Callout tone="warning" title="Indicators are not proof">
          <p>
            MailTrace highlights evidence and explains it, but automated indicators are not definitive proof that an email is malicious
            or safe. Legitimate mail can look unusual, and well-crafted phishing can look normal. Use the findings to guide your own
            judgement and your organisation's reporting process.
          </p>
        </Callout>

        <section aria-labelledby="features-heading">
          <h2 id="features-heading">What the Phishing Analyser examines</h2>
          <div className="grid grid--3">
            {FEATURES.map(feature => (
              <div key={feature.title} className="card card--compact">
                <div className="card__icon card__icon--accent">
                  <feature.icon size={20} aria-hidden="true" />
                </div>
                <h3>{feature.title}</h3>
                <p className="muted small" style={{ margin: 0 }}>
                  {feature.text}
                </p>
              </div>
            ))}
          </div>
          <p style={{ marginTop: 'var(--space-3)' }}>
            <Link to="/analyser" className="button button--primary">
              Open the Phishing Analyser <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </p>
        </section>

        <div className="grid grid--2">
          <section className="card" aria-labelledby="learn-heading">
            <div className="card__icon">
              <BookOpen size={22} aria-hidden="true" />
            </div>
            <h2 id="learn-heading">Learning Centre</h2>
            <p className="muted">
              Three structured learning paths — everyday email safety, cybersecurity foundations, and SOC operations and email
              forensics — with exercises, knowledge checks, a glossary and links into the analyser. Everything works offline.
            </p>
            <Link to="/learn" className="button button--secondary">
              Start learning <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </section>
          <section className="card" aria-labelledby="soc-heading">
            <div className="card__icon">
              <GraduationCap size={22} aria-hidden="true" />
            </div>
            <h2 id="soc-heading">SOC Training</h2>
            <p className="muted">
              Practise on fictional, synthetic emails: a laboratory of investigation scenarios, a guided ten-step investigation and
              complete SOC case studies covering triage, investigation, containment and escalation.
            </p>
            <div className="cluster">
              <Link to="/training" className="button button--secondary">
                Open SOC Training <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link to="/training/lab" className="button button--ghost">
                <FlaskConical size={16} aria-hidden="true" /> Laboratory
              </Link>
            </div>
          </section>
        </div>

        <section className="card" aria-labelledby="formats-heading">
          <h2 id="formats-heading">Supported formats</h2>
          <p className="muted">
            Formats are identified from file content, not from the file name. Support levels are reported honestly: a format listed
            as partial or best effort may not yield every field.
          </p>
          <Suspense fallback={<p className="muted">Loading format support…</p>}>
            <SupportMatrix detailed={false} />
          </Suspense>
          <p className="small" style={{ marginTop: 'var(--space-3)' }}>
            Full details, limitations and FAQs are in <Link to="/help">Help &amp; About</Link>.
          </p>
        </section>

        <section className="card card--compact" aria-labelledby="limits-heading">
          <div className="cluster">
            <ShieldCheck size={20} aria-hidden="true" />
            <h2 id="limits-heading" style={{ margin: 0, fontSize: '1.1rem' }}>
              Honest limitations
            </h2>
          </div>
          <ul className="small" style={{ marginTop: 'var(--space-3)' }}>
            <li>Authentication-Results headers are claims made by receiving servers; MailTrace labels them as reported, not verified.</li>
            <li>The Received route is a reconstruction from headers, not the complete physical path, and early hops can be forged.</li>
            <li>Independent DKIM, SPF and DMARC checks need DNS data and, for DKIM, the original unmodified message.</li>
            <li>MSG, PST and OST support depends on what can be extracted locally; see the support table above.</li>
          </ul>
        </section>
      </div>
    </Page>
  )
}
