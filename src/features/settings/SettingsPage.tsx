import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Monitor, Moon, RotateCcw, Sun, Trash } from 'lucide-react'
import { Page } from '../../components/Page'
import { Callout } from '../../components/Callout'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useProgress, useSettings } from '../../app/settings/context'
import {
  DEFAULT_SETTINGS,
  LIMIT_BOUNDS,
  MAX_LIST_ITEMS,
  parseHostList,
  validateDohEndpoint,
  type MotionPreference,
  type ResolverChoice,
  type Settings,
  type ThemePreference,
} from '../../app/settings/schema'
import { DOH_PROVIDERS } from '../../core/dns/doh'
import { ExternalLink } from '../../components/ExternalLink'
import { DEMO_RESOLVER_LABEL } from '../analyser/resolver'
import { useHashTarget } from '../../hooks/useHashTarget'

const THEMES: { id: ThemePreference; label: string; description: string; icon: ReactNode }[] = [
  { id: 'system', label: 'System default', description: 'Follow your device’s light or dark setting.', icon: <Monitor size={20} aria-hidden="true" /> },
  { id: 'light', label: 'Light', description: 'Light surfaces with dark text.', icon: <Sun size={20} aria-hidden="true" /> },
  { id: 'dark', label: 'Dark', description: 'Navy and slate surfaces with light text.', icon: <Moon size={20} aria-hidden="true" /> },
]

const MOTIONS: { id: MotionPreference; label: string }[] = [
  { id: 'system', label: 'System default' },
  { id: 'reduce', label: 'Reduce motion' },
  { id: 'full', label: 'Allow animations' },
]

function SettingsSection({ id, title, description, children }: { id: string; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="card stack">
      <div>
        <h2 id={id} tabIndex={-1} style={{ fontSize: '1.25rem' }}>
          {title}
        </h2>
        {description && <div className="muted small">{description}</div>}
      </div>
      {children}
    </section>
  )
}

function NumberSetting({ id, label, hint, value, bounds, onCommit }: { id: string; label: string; hint?: string; value: number; bounds: { min: number; max: number }; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(String(value))
  }
  const parsed = Number(draft)
  const error = draft.trim() === '' || !Number.isInteger(parsed) || parsed < bounds.min || parsed > bounds.max ? `Enter a whole number from ${bounds.min} to ${bounds.max}.` : null
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        className="input"
        style={{ maxWidth: '12rem' }}
        min={bounds.min}
        max={bounds.max}
        step={1}
        value={draft}
        aria-invalid={!!error}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
        onChange={event => {
          setDraft(event.target.value)
          const next = Number(event.target.value)
          if (event.target.value.trim() !== '' && Number.isInteger(next) && next >= bounds.min && next <= bounds.max) onCommit(next)
        }}
      />
      <span id={`${id}-hint`} className="field__hint">
        {hint ? `${hint} ` : ''}Allowed: {bounds.min}–{bounds.max}.
      </span>
      {error && (
        <span id={`${id}-error`} className="field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

function HostListSetting({ id, label, hint, values, onCommit }: { id: string; label: string; hint: string; values: string[]; onCommit: (values: string[]) => void }) {
  const [draft, setDraft] = useState(values.join('\n'))
  const [lastValues, setLastValues] = useState(values)
  const [invalid, setInvalid] = useState<string[]>([])
  if (values !== lastValues) {
    setLastValues(values)
    setDraft(values.join('\n'))
  }
  const apply = () => {
    const parsed = parseHostList(draft)
    setInvalid(parsed.invalid)
    onCommit(parsed.values)
  }
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className="textarea"
        rows={3}
        spellCheck={false}
        value={draft}
        aria-describedby={`${id}-hint`}
        onChange={event => setDraft(event.target.value)}
        onBlur={apply}
      />
      <span id={`${id}-hint`} className="field__hint">
        {hint} One per line or comma separated; up to {MAX_LIST_ITEMS}. Saved when you leave the field.
      </span>
      {invalid.length > 0 && (
        <span className="field__error" role="alert">
          Ignored invalid entries: {invalid.join(', ')}
        </span>
      )}
    </div>
  )
}

function CustomEndpointSetting({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [touched, setTouched] = useState(false)
  const error = validateDohEndpoint(draft)
  return (
    <div className="field">
      <label className="field__label" htmlFor="doh-custom">
        Custom DNS-over-HTTPS endpoint
      </label>
      <input
        id="doh-custom"
        type="url"
        className="input"
        placeholder="https://dns.example/dns-query"
        value={draft}
        aria-invalid={touched && !!error}
        aria-describedby={`doh-custom-hint${touched && error ? ' doh-custom-error' : ''}`}
        onChange={event => {
          setDraft(event.target.value)
          if (!validateDohEndpoint(event.target.value)) onCommit(event.target.value.trim())
        }}
        onBlur={() => setTouched(true)}
      />
      <span id="doh-custom-hint" className="field__hint">
        Must be an https:// URL of a service that supports the JSON DNS API (application/dns-json).
      </span>
      {touched && error && (
        <span id="doh-custom-error" className="field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function SettingsPage() {
  const { settings, resolvedTheme, persisted, update, resetAll } = useSettings()
  const { progress, tracking, clearProgress } = useProgress()
  const [confirmReset, setConfirmReset] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [status, setStatus] = useState('')
  useHashTarget()

  const set = (updater: (current: Settings) => Settings, message?: string) => {
    update(updater)
    if (message) setStatus(message)
  }
  const completedCount = Object.keys(progress.chapters).length
  const verification = settings.onlineVerification

  return (
    <Page title="Settings" eyebrow="Preferences" lead="Settings are stored only in this browser on this device. No email content is ever stored." narrow>
      <div className="stack">
        {!persisted && (
          <Callout tone="warning" role="alert" title="Settings could not be saved">
            Your browser blocked local storage, so changes apply only until you close MailTrace.
          </Callout>
        )}
        <p className="visually-hidden" role="status" aria-live="polite">
          {status}
        </p>

        <SettingsSection id="appearance" title="Appearance">
          <fieldset>
            <legend className="field__label">Theme</legend>
            <div className="choice-grid">
              {THEMES.map(theme => (
                <label key={theme.id} className="choice-card">
                  <input
                    type="radio"
                    name="theme"
                    value={theme.id}
                    checked={settings.theme === theme.id}
                    onChange={() => set(current => ({ ...current, theme: theme.id }), `Theme set to ${theme.label}.`)}
                  />
                  <span className="cluster">
                    {theme.icon}
                    <strong>{theme.label}</strong>
                  </span>
                  <span className="small muted">{theme.description}</span>
                </label>
              ))}
            </div>
            <p className="small muted">
              Currently showing the {resolvedTheme} theme{settings.theme === 'system' ? ' (from your system setting)' : ''}.
            </p>
          </fieldset>
          <fieldset>
            <legend className="field__label">Animations and motion</legend>
            <div className="cluster">
              {MOTIONS.map(motion => (
                <label key={motion.id} className="checkbox">
                  <input
                    type="radio"
                    name="motion"
                    value={motion.id}
                    checked={settings.motion === motion.id}
                    onChange={() => set(current => ({ ...current, motion: motion.id }), `Motion set to ${motion.label}.`)}
                  />{' '}
                  {motion.label}
                </label>
              ))}
            </div>
          </fieldset>
        </SettingsSection>

        <SettingsSection
          id="online-verification"
          title="Online verification"
          description="Optional independent checks of DKIM signatures and DNS records. Off by default; MailTrace works fully offline without it."
        >
          <Callout tone="info" title="What is sent when you verify">
            <ul>
              <li>
                Only <strong>DNS names</strong> are sent — for example <code>selector._domainkey.example.com</code> or <code>_dmarc.example.com</code> — to
                the DNS-over-HTTPS provider you choose below.
              </li>
              <li>No message content, headers, email addresses, URLs or attachments are ever sent.</li>
              <li>The provider can see that your device looked up those names, and your IP address, as with any DNS lookup.</li>
              <li>You confirm the initial queries before verification. DNS records may require follow-up queries. SPF checks stop if a query would disclose the sender mailbox.</li>
            </ul>
          </Callout>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={verification.enabled}
              onChange={event =>
                set(
                  current => ({ ...current, onlineVerification: { ...current.onlineVerification, enabled: event.target.checked } }),
                  event.target.checked ? 'Online verification enabled.' : 'Online verification disabled.',
                )
              }
            />{' '}
            Allow online verification
          </label>
          <fieldset disabled={!verification.enabled}>
            <legend className="field__label">DNS resolver</legend>
            <div className="stack stack--sm">
              {DOH_PROVIDERS.map(provider => (
                <label key={provider.id} className="checkbox">
                  <input
                    type="radio"
                    name="resolver"
                    value={provider.id}
                    checked={verification.provider === provider.id}
                    onChange={() => set(current => ({ ...current, onlineVerification: { ...current.onlineVerification, provider: provider.id as ResolverChoice } }))}
                  />{' '}
                  <span>
                    {provider.label} <span className="small muted mono break-all">({provider.endpoint})</span>
                    {provider.documentation && (
                      <>
                        {' '}
                        <span className="small">
                          <ExternalLink href={provider.documentation}>Privacy and documentation</ExternalLink>
                        </span>
                      </>
                    )}
                  </span>
                </label>
              ))}
              <label className="checkbox">
                <input
                  type="radio"
                  name="resolver"
                  value="custom"
                  checked={verification.provider === 'custom'}
                  onChange={() => set(current => ({ ...current, onlineVerification: { ...current.onlineVerification, provider: 'custom' } }))}
                />{' '}
                Custom DNS-over-HTTPS endpoint
              </label>
              <label className="checkbox">
                <input
                  type="radio"
                  name="resolver"
                  value="demo"
                  checked={verification.provider === 'demo'}
                  onChange={() => set(current => ({ ...current, onlineVerification: { ...current.onlineVerification, provider: 'demo' } }))}
                />{' '}
                <span>
                  {DEMO_RESOLVER_LABEL}
                  <span className="small muted" style={{ display: 'block' }}>
                    Answers only for the built-in “dkim-verifiable” sample. Nothing leaves your device.
                  </span>
                </span>
              </label>
              {verification.provider === 'custom' && (
                <CustomEndpointSetting
                  value={verification.customEndpoint}
                  onCommit={value => set(current => ({ ...current, onlineVerification: { ...current.onlineVerification, customEndpoint: value } }))}
                />
              )}
            </div>
          </fieldset>
        </SettingsSection>

        <SettingsSection
          id="analysis"
          title="Analysis defaults"
          description="The trust boundary decides which Received and Authentication-Results headers were added by servers you trust. Headers below it could have been written by the sender."
        >
          <NumberSetting
            id="trusted-top-hops"
            label="Trusted top hops"
            hint="Number of topmost Received headers added by your own mail system. 0 means none are assumed trusted."
            value={settings.trustBoundary.trustedTopHops}
            bounds={LIMIT_BOUNDS.trustedTopHops}
            onCommit={value => set(current => ({ ...current, trustBoundary: { ...current.trustBoundary, trustedTopHops: value } }))}
          />
          <HostListSetting
            id="trusted-hosts"
            label="Trusted host suffixes"
            hint="Host names of your receiving mail servers, e.g. mx.example.com or example.com."
            values={settings.trustBoundary.trustedHostSuffixes}
            onCommit={values => set(current => ({ ...current, trustBoundary: { ...current.trustBoundary, trustedHostSuffixes: values } }))}
          />
          <HostListSetting
            id="trusted-authserv"
            label="Trusted authserv-ids"
            hint="Identifiers your own mail system writes in Authentication-Results headers."
            values={settings.trustBoundary.trustedAuthservIds}
            onCommit={values => set(current => ({ ...current, trustBoundary: { ...current.trustBoundary, trustedAuthservIds: values } }))}
          />
          <h3 style={{ fontSize: '1.05rem' }}>Processing limits</h3>
          <p className="small muted">Limits protect your device from very large or malicious input.</p>
          <div className="grid grid--3">
            <NumberSetting
              id="limit-urls"
              label="Maximum URLs per message"
              value={settings.limits.maxUrls}
              bounds={LIMIT_BOUNDS.maxUrls}
              onCommit={value => set(current => ({ ...current, limits: { ...current.limits, maxUrls: value } }))}
            />
            <NumberSetting
              id="limit-messages"
              label="Maximum messages per mailbox"
              value={settings.limits.maxMessages}
              bounds={LIMIT_BOUNDS.maxMessages}
              onCommit={value => set(current => ({ ...current, limits: { ...current.limits, maxMessages: value } }))}
            />
            <NumberSetting
              id="limit-timeout"
              label="Processing time limit (seconds)"
              value={settings.limits.timeoutSeconds}
              bounds={LIMIT_BOUNDS.timeoutSeconds}
              onCommit={value => set(current => ({ ...current, limits: { ...current.limits, timeoutSeconds: value } }))}
            />
          </div>
          <p className="small muted">
            Defaults: {DEFAULT_SETTINGS.limits.maxUrls} URLs, {DEFAULT_SETTINGS.limits.maxMessages} messages, {DEFAULT_SETTINGS.limits.timeoutSeconds} seconds.
          </p>
        </SettingsSection>

        <SettingsSection id="reports" title="Reports">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.report.includeSensitive}
              onChange={event => set(current => ({ ...current, report: { includeSensitive: event.target.checked } }))}
            />{' '}
            Include sensitive data (addresses, subject, raw headers) in exported reports by default
          </label>
          <p className="small muted">You can still change this for each export. Off by default so reports can be shared more safely.</p>
        </SettingsSection>

        <SettingsSection id="progress" title="Learning progress">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.progressTracking}
              onChange={event =>
                set(current => ({ ...current, progressTracking: event.target.checked }), event.target.checked ? 'Progress tracking turned on.' : 'Progress tracking turned off.')
              }
            />{' '}
            Remember which chapters I have completed on this device
          </label>
          <p className="small muted">
            Off by default. When on, only chapter identifiers and completion dates are stored locally — never quiz answers or email content.
            {!tracking && ' Turning tracking off does not delete existing records; use “Clear progress” for that.'}
          </p>
          <div className="cluster">
            <button type="button" className="button button--secondary" onClick={() => setConfirmClear(true)}>
              <Trash size={16} aria-hidden="true" /> Clear progress
            </button>
            {tracking && (
              <span className="small">
                {completedCount} chapter{completedCount === 1 ? '' : 's'} marked complete. <Link to="/learn">Go to the Learning Centre</Link>
              </span>
            )}
          </div>
        </SettingsSection>

        <SettingsSection id="reset" title="Reset">
          <p>Restore every setting to its default. Learning progress is not affected.</p>
          <div>
            <button type="button" className="button button--danger" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={16} aria-hidden="true" /> Reset all settings
            </button>
          </div>
        </SettingsSection>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset all settings?"
        confirmLabel="Reset settings"
        tone="danger"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          resetAll()
          setConfirmReset(false)
          setStatus('All settings have been reset to their defaults.')
        }}
      >
        <p>Theme, online verification, trust boundary, limits and report defaults will return to their defaults.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmClear}
        title="Clear learning progress?"
        confirmLabel="Clear progress"
        tone="danger"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          clearProgress()
          setConfirmClear(false)
          setStatus('Learning progress cleared.')
        }}
      >
        <p>All chapter completion records stored on this device will be deleted. This cannot be undone.</p>
      </ConfirmDialog>
    </Page>
  )
}
