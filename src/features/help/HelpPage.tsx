import { Link } from 'react-router-dom'
import { Page } from '../../components/Page'
import { SupportMatrix } from '../../components/SupportMatrix'
import { Disclosure } from '../../components/Disclosure'
import { ENGINE_VERSION, SCORE_WEIGHTS, SCORING_METHOD } from '../../core/analysis'
import { SEVERITY_LABELS, SEVERITY_ORDER } from '../../components/Badges'
import { APP_VERSION } from '../../app/version'
import { detectPlatform } from '../../platform/platform'
import { useHashTarget } from '../../hooks/useHashTarget'

const TOC = [
  { id: 'how-to-use', label: 'How to use MailTrace' },
  { id: 'email-headers', label: 'Find and copy email headers' },
  { id: 'formats', label: 'Supported formats' },
  { id: 'privacy', label: 'Privacy and security' },
  { id: 'scoring', label: 'How the assessment works' },
  { id: 'shortcuts', label: 'Keyboard use' },
  { id: 'limitations', label: 'Limitations' },
  { id: 'faq', label: 'Frequently asked questions' },
  { id: 'accessibility', label: 'Accessibility statement' },
  { id: 'about', label: 'About and licences' },
]

const FAQ = [
  {
    q: 'Does MailTrace upload my email anywhere?',
    a: 'No. Files and pasted text are processed entirely on your device, in memory. Nothing is uploaded, and the analysis is discarded when you reset or close the app.',
  },
  {
    q: 'Can MailTrace tell me for certain that an email is phishing?',
    a: 'No. It highlights technical indicators and explains them. Legitimate email can trigger indicators (for example forwarding or mailing lists), and well-crafted phishing can pass every technical check. Use the results as evidence alongside context and your organisation’s procedures.',
  },
  {
    q: 'Why does it say SPF, DKIM or DMARC results are only “reported”?',
    a: 'Authentication results are written into the headers by receiving servers. MailTrace shows who reported them and whether that server is inside your trust boundary. Independent DKIM verification is possible only when you enable online verification in Settings.',
  },
  {
    q: 'Why are links in the email not clickable?',
    a: 'To protect you. URLs are shown as text so they cannot be opened by accident. You can copy them, or explicitly choose an external reputation service after a warning.',
  },
  {
    q: 'Why is the route not the full path the message took?',
    a: 'Received headers are added by each server and can be forged below your trust boundary. Some internal hops are never recorded. The route diagram shows only what the headers claim.',
  },
  {
    q: 'Is my learning progress tracked?',
    a: 'Only if you opt in under Settings. Progress is then stored on this device only, and you can clear it at any time.',
  },
]

export function HelpPage() {
  useHashTarget()
  const platform = detectPlatform()

  return (
    <Page title="Help & About" eyebrow="Help" lead="How to use MailTrace, what it can and cannot tell you, and how it protects your privacy.">
      <div className="split split--sidebar-left">
        <aside className="no-print">
          <nav className="toc card card--compact" aria-label="Help contents">
            <h2 style={{ fontSize: '1rem', margin: 0 }}>Contents</h2>
            <ol>
              {TOC.map(item => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    onClick={event => {
                      event.preventDefault()
                      const target = document.getElementById(item.id)
                      target?.scrollIntoView({ block: 'start' })
                      target?.focus({ preventScroll: true })
                    }}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <div className="prose stack">
          <section aria-labelledby="how-to-use">
            <h2 id="how-to-use" tabIndex={-1}>
              How to use MailTrace
            </h2>
            <ol>
              <li>
                Open the <Link to="/analyser">Phishing Analyser</Link>. Drop an email file onto the import area, choose a file, or switch to “Paste headers”
                and paste the raw message headers.
              </li>
              <li>For mailbox files (MBOX, PST, OST), pick the message you want to analyse from the list.</li>
              <li>
                Start with the <strong>Overview</strong> tab, then work through Headers, Routing, Authentication, Identity, URLs and Findings. Each
                finding explains the evidence, why it matters, its limitations and a recommended action.
              </li>
              <li>Export a JSON or HTML report from the Export tab if you need to share your findings. Sensitive data is excluded unless you choose to include it.</li>
              <li>Select “Reset” to clear everything from memory.</li>
            </ol>
            <p>
              See <a href="#email-headers" onClick={event => {
                event.preventDefault()
                const target = document.getElementById('email-headers')
                target?.scrollIntoView({ block: 'start' })
                target?.focus({ preventScroll: true })
              }}>how to find and copy email headers</a>, or use the <Link to="/analyser/samples">sample library</Link> to practise safely.
            </p>
          </section>

          <section aria-labelledby="email-headers">
            <h2 id="email-headers" tabIndex={-1}>Find and copy email headers</h2>
            <p>
              Full headers contain technical fields such as Received and Authentication-Results, not just the sender and subject shown above an email.
              Open the original message in your mail app and use the steps below. Menus can vary by version and account.
            </p>
            <p>
              When a source view shows the whole message, the headers are the first block of lines, ending at the first blank line. Select that block,
              including any indented continuation lines, if you do not want to copy the message body. On Windows, use Ctrl+A to select all in a headers
              box and Ctrl+C to copy; on Mac use Command+A and Command+C. You can also paste a complete raw message, but it may contain private content.
              Headers themselves can contain personal information, so handle them in accordance with your organisation’s policies.
            </p>

            <h3>Gmail and Google Workspace (web)</h3>
            <ol>
              <li>Open the email and select the three-dot <strong>More</strong> menu next to its Reply button.</li>
              <li>Select <strong>Show original</strong>.</li>
              <li>Select <strong>Copy to clipboard</strong>, or select and copy the header block from the original message.</li>
            </ol>

            <h3>New Outlook for Windows and Outlook on the web</h3>
            <ol>
              <li>Open the email and select <strong>More actions</strong> (three dots) in the message pane.</li>
              <li>Select <strong>View</strong>, then <strong>View message details</strong> or <strong>View message source</strong>, depending on your version.</li>
              <li>Select and copy the headers from the window that opens.</li>
            </ol>

            <h3>Classic Outlook for Windows</h3>
            <ol>
              <li>Double-click the email to open it in a separate window.</li>
              <li>Select <strong>File</strong>, then <strong>Properties</strong>.</li>
              <li>Click inside the <strong>Internet headers</strong> box, select all and copy.</li>
            </ol>

            <h3>Outlook for Mac</h3>
            <ol>
              <li>Select the email in the message list, or open it.</li>
              <li>Right-click the message, or open its three-dot menu, and select <strong>View Source</strong>.</li>
              <li>Select and copy the header block at the start of the source.</li>
            </ol>

            <h3>Apple Mail for Mac</h3>
            <ol>
              <li>Select or open the email.</li>
              <li>In the menu bar, select <strong>View</strong> &gt; <strong>Message</strong> &gt; <strong>Raw Source</strong>.</li>
              <li>Select and copy the header block at the start of the source window.</li>
            </ol>

            <h3>Mozilla Thunderbird</h3>
            <ol>
              <li>Select or open the email.</li>
              <li>Select <strong>View</strong> &gt; <strong>Message Source</strong>, or press Ctrl+U on Windows/Linux or Command+U on Mac.</li>
              <li>Select and copy the header block at the start of the source window.</li>
            </ol>

            <h3>Yahoo Mail and AOL Mail (web)</h3>
            <ol>
              <li>Open the email and select <strong>More</strong> (three dots).</li>
              <li>Select <strong>View raw message</strong>.</li>
              <li>Select and copy the header block at the start of the raw message.</li>
            </ol>

            <h3>iCloud Mail (web)</h3>
            <ol>
              <li>Open the email on iCloud.com.</li>
              <li>Open the message actions menu and select <strong>Show All Headers</strong>.</li>
              <li>Select and copy the displayed headers. If you cannot select them or need the full raw source, open the same message in Apple Mail for Mac and follow the steps above.</li>
            </ol>

            <h3>Proton Mail (web)</h3>
            <ol>
              <li>Open the email and select <strong>More</strong> (three dots).</li>
              <li>Select <strong>View headers</strong>.</li>
              <li>Select and copy the headers, or download them and open the downloaded text file to copy its contents.</li>
            </ol>

            <h3>Zoho Mail (web)</h3>
            <ol>
              <li>Open the email and select <strong>More Actions</strong> in the message pane.</li>
              <li>Select <strong>Show Original</strong>.</li>
              <li>Select <strong>Copy to clipboard</strong> if available, or select and copy the header block.</li>
            </ol>

            <h3>Mobile email apps</h3>
            <p>
              Mobile apps, including Gmail, Outlook and Samsung Email on Android, may not expose complete headers. If you cannot find a
              “Show original”, “View source” or “View headers” option in the message menu, open the same mailbox in its web or desktop client and
              follow the relevant steps above. On a phone, use your browser’s desktop-site option if necessary, then touch and hold the text to select
              and copy it. Do not forward the message as a normal email: forwarding can change or omit the original headers.
            </p>
            <p>
              Return to the <Link to="/analyser?mode=paste">Phishing Analyser’s Paste headers option</Link>, paste the copied text and select
              <strong> Analyse</strong>. If you have an original .eml or .msg file instead, use <strong>Import file</strong>.
            </p>
          </section>

          <section aria-labelledby="formats">
            <h2 id="formats" tabIndex={-1}>
              Supported formats
            </h2>
            <SupportMatrix detailed />
          </section>

          <section aria-labelledby="privacy">
            <h2 id="privacy" tabIndex={-1}>
              Privacy and security
            </h2>
            <ul>
              <li>All parsing and analysis runs locally on your device. MailTrace has no server, no accounts, no analytics and no tracking.</li>
              <li>Email content is held in memory only and is never written to storage. Reset clears it immediately.</li>
              <li>
                Online verification is <strong>off by default</strong>. If you enable it in <Link to="/settings#online-verification">Settings</Link>, only
                DNS names (such as a DKIM selector record or a domain’s DMARC record) are sent to the DNS-over-HTTPS provider you choose — never message
                content, addresses or headers.
              </li>
              <li>HTML email bodies are never rendered; they are shown as source text. Remote images are never loaded. Links from emails are never clickable.</li>
              <li>Settings, and learning progress if you opt in, are stored in your browser’s local storage on this device only.</li>
            </ul>
          </section>

          <section aria-labelledby="scoring">
            <h2 id="scoring" tabIndex={-1}>
              How the assessment works
            </h2>
            <p>{SCORING_METHOD}</p>
            <div className="table-wrap" role="region" aria-label="Score weights" tabIndex={0}>
              <table className="table">
                <caption className="visually-hidden">Score weight per finding severity</caption>
                <thead>
                  <tr>
                    <th scope="col">Finding severity</th>
                    <th scope="col">Weight</th>
                  </tr>
                </thead>
                <tbody>
                  {SEVERITY_ORDER.map(severity => (
                    <tr key={severity}>
                      <th scope="row">{SEVERITY_LABELS[severity]}</th>
                      <td>{SCORE_WEIGHTS[severity]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>The assessment is a transparent, rule-based summary of evidence, not a probability and not a verdict.</p>
          </section>

          <section aria-labelledby="shortcuts">
            <h2 id="shortcuts" tabIndex={-1}>
              Keyboard use
            </h2>
            <div className="table-wrap" role="region" aria-label="Keyboard controls" tabIndex={0}>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Keys</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Tab / Shift+Tab</th>
                    <td>Move between controls. The first Tab on each page offers “Skip to main content”.</td>
                  </tr>
                  <tr>
                    <th scope="row">Left / Right arrows, Home, End</th>
                    <td>Move between tabs in the analyser results.</td>
                  </tr>
                  <tr>
                    <th scope="row">Enter or Space</th>
                    <td>Activate a button, open the file picker from the import area, or select a hop in the route diagram.</td>
                  </tr>
                  <tr>
                    <th scope="row">Up / Down arrows</th>
                    <td>Move within open menus such as “External investigation…”.</td>
                  </tr>
                  <tr>
                    <th scope="row">Escape</th>
                    <td>Close the mobile menu, a dialog or a menu and return focus to the control that opened it.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="limitations">
            <h2 id="limitations" tabIndex={-1}>
              Limitations
            </h2>
            <ul>
              <li>Header analysis cannot prove who sent a message. Headers below your trust boundary can be forged.</li>
              <li>Authentication results are those reported by receiving servers unless independently verified; SPF cannot be re-evaluated after delivery.</li>
              <li>URL checks are offline and structural. MailTrace does not know whether a domain is malicious or a page is a phishing site.</li>
              <li>Attachments are listed with metadata only; they are never opened or scanned for malware.</li>
              <li>PST and OST support covers common Unicode files; encrypted, compressed or damaged files may not be readable.</li>
              <li>The MITRE ATT&amp;CK mapping is an educational aid and may be incomplete.</li>
            </ul>
          </section>

          <section aria-labelledby="faq">
            <h2 id="faq" tabIndex={-1}>
              Frequently asked questions
            </h2>
            <div className="stack stack--sm">
              {FAQ.map(item => (
                <Disclosure key={item.q} summary={item.q} headingLevel={3}>
                  <p>{item.a}</p>
                </Disclosure>
              ))}
            </div>
            <p>
              Unfamiliar terms are explained in the <Link to="/learn/glossary">glossary</Link>.
            </p>
          </section>

          <section aria-labelledby="accessibility">
            <h2 id="accessibility" tabIndex={-1}>
              Accessibility statement
            </h2>
            <p>
              MailTrace aims to meet WCAG 2.2 level AA. It supports keyboard-only use, screen readers, browser zoom up to 400%, light and dark themes, and
              reduced motion (following your system setting or the override in <Link to="/settings">Settings</Link>). Diagrams have equivalent text
              alternatives and status changes are announced.
            </p>
            <p>If you find a barrier, please report it to the people who provided this copy of MailTrace so it can be fixed.</p>
          </section>

          <section aria-labelledby="about">
            <h2 id="about" tabIndex={-1}>
              About and licences
            </h2>
            <dl className="dl">
              <div>
                <dt>App version</dt>
                <dd>{APP_VERSION}</dd>
              </div>
              <div>
                <dt>Analysis engine version</dt>
                <dd>{ENGINE_VERSION}</dd>
              </div>
              <div>
                <dt>Platform</dt>
                <dd>{platform === 'tauri' ? 'Desktop app' : platform === 'android' ? 'Android app' : 'Web browser'}</dd>
              </div>
            </dl>
            <p>
              MailTrace is built with open-source software including React, React Router, Zod and Lucide icons, each under its own licence (MIT or ISC).
              Sample emails, scenarios and case studies are fictional and use reserved example domains and documentation IP ranges. MITRE ATT&amp;CK® is a
              registered trademark of The MITRE Corporation; technique names are used for reference.
            </p>
          </section>
        </div>
      </div>
    </Page>
  )
}
