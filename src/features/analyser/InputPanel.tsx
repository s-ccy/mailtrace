import { useId, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardPaste, FileText, FileUp, Play, Trash, Upload } from 'lucide-react'
import { useAnalysis, type AnalysisInputMode } from '../../app/analysis/context'
import { useSettings } from '../../app/settings/context'
import { limitsFromSettings } from '../../app/analysis/AnalysisProvider'
import { readClipboardText } from '../../platform/platform'
import { getSample } from '../../content/sample-emails'
import { formatBytes } from './labels'
import { TermText } from './terms'

export const ACCEPTED_FILES = '.eml,.msg,.mbox,.mbx,.pst,.ost,message/rfc822,application/vnd.ms-outlook,application/mbox'
const EXAMPLE_SAMPLE_ID = 'reply-to-mismatch'

export type InputMode = AnalysisInputMode

/** Light pre-check so obviously wrong input gets an immediate, helpful message. */
export function validatePastedText(text: string, maxBytes: number): string | null {
  if (!text.trim()) return 'Paste some email headers (or a complete raw message) before analysing.'
  const size = new Blob([text]).size
  if (size > maxBytes) return `The pasted text is ${formatBytes(size)}, which exceeds the ${formatBytes(maxBytes)} limit. Paste only the header block, or import the file instead.`
  if (!/^[!-9;-~]+[ \t]*:/m.test(text)) {
    return 'No header fields were found. Header lines look like "Name: value", for example "Received: from …" or "Authentication-Results: …".'
  }
  return null
}

export function InputPanel({ mode, onModeChange }: { mode: InputMode; onModeChange: (mode: InputMode) => void }) {
  const { analyseFile, analyseText, pasteText, setPasteText, isBusy } = useAnalysis()
  const { settings } = useSettings()
  const limits = limitsFromSettings(settings)
  const fileInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [pasteError, setPasteError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const textareaId = useId()
  const hintId = useId()
  const errorId = useId()

  const handleFiles = (files: FileList | File[] | null) => {
    setNotice(null)
    const list = files ? Array.from(files) : []
    if (list.length === 0) return
    const file = list[0]
    if (list.length > 1) setNotice(`${list.length} files were provided. MailTrace analyses one file at a time; “${file.name}” was selected. Mailbox files (MBOX, PST, OST) can contain many messages.`)
    if (file.size === 0) {
      setFileError(`“${file.name}” is empty (0 bytes).`)
      return
    }
    if (file.size > limits.maxContainerBytes) {
      setFileError(`“${file.name}” is ${formatBytes(file.size)}, larger than the ${formatBytes(limits.maxContainerBytes)} limit.`)
      return
    }
    setFileError(null)
    void analyseFile(file)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    if (isBusy) return
    handleFiles(event.dataTransfer.files)
  }

  const onDropzoneKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      fileInput.current?.click()
    }
  }

  const analysePaste = () => {
    const problem = validatePastedText(pasteText, limits.maxMessageBytes)
    setPasteError(problem)
    if (problem) {
      document.getElementById(textareaId)?.focus()
      return
    }
    void analyseText(pasteText, 'Pasted headers')
  }

  const loadExample = () => {
    const sample = getSample(EXAMPLE_SAMPLE_ID)
    if (!sample) {
      setNotice('The example is unavailable. Paste headers or choose a file instead.')
      return
    }
    setPasteText(sample.raw)
    setPasteError(null)
    setNotice(`Loaded the fictional example “${sample.name}”. Select Analyse to inspect it.`)
  }

  const pasteFromClipboard = async () => {
    setNotice(null)
    try {
      const text = await readClipboardText()
      if (!text) {
        setNotice('The clipboard is empty or does not contain text.')
        return
      }
      setPasteText(text)
      setPasteError(null)
      setNotice('Pasted from the clipboard. Nothing has been analysed yet.')
    } catch {
      setNotice('Clipboard access is not available here. Use Ctrl+V (or ⌘+V) inside the text box instead.')
    }
  }

  return (
    <section className="card" aria-labelledby="input-heading">
      <div className="card__header">
        <div>
          <h2 id="input-heading">Analyse an email</h2>
          <p className="card__subtitle">Processing happens locally on this device. Nothing is uploaded.</p>
        </div>
        <div className="segmented" role="group" aria-label="Input method">
          <button type="button" aria-pressed={mode === 'file'} onClick={() => onModeChange('file')}>
            <FileUp size={16} aria-hidden="true" /> Import file
          </button>
          <button type="button" aria-pressed={mode === 'paste'} onClick={() => onModeChange('paste')}>
            <ClipboardPaste size={16} aria-hidden="true" /> Paste headers
          </button>
        </div>
      </div>

      {mode === 'file' ? (
        <div className="stack">
          <div
            className="dropzone"
            role="button"
            tabIndex={isBusy ? -1 : 0}
            aria-disabled={isBusy}
            aria-describedby={`${hintId}-file`}
            data-dragging={dragging}
            onClick={() => !isBusy && fileInput.current?.click()}
            onKeyDown={onDropzoneKey}
            onDragOver={event => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <Upload size={36} aria-hidden="true" className="dropzone__icon" />
            <p className="dropzone__title">Drop an email file here, or select to choose a file</p>
            <p id={`${hintId}-file`} className="muted small" style={{ margin: 0 }}>
              .eml, .msg, .mbox, .pst or .ost — up to {formatBytes(limits.maxContainerBytes)}. The format is detected from the file
              content, not its name.
            </p>
          </div>
          <p className="small muted"><TermText text="Learn about EML, MSG, MBOX, PST and OST formats." /></p>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED_FILES}
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={event => {
              handleFiles(event.target.files)
              event.target.value = ''
            }}
          />
          <div className="cluster">
            <button type="button" className="button button--primary" disabled={isBusy} onClick={() => fileInput.current?.click()}>
              <FileText size={18} aria-hidden="true" /> Choose file…
            </button>
          </div>
          {fileError && (
            <p className="field__error" role="alert">
              {fileError}
            </p>
          )}
        </div>
      ) : (
        <div>
          <div className="field">
            <label htmlFor={textareaId} className="field__label">
              Raw email headers or complete raw message
            </label>
            <span id={hintId} className="field__hint">
              Paste complete or partial headers (for example only Received or Authentication-Results lines). Look for “Show original” or
              “View source” in your email’s menu. <Link to="/help#email-headers">Find and copy headers for your email app</Link>.
              Incomplete headers can be analysed; MailTrace explains which checks are then impossible.
            </span>
            <textarea
              id={textareaId}
              className="textarea"
              value={pasteText}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-invalid={pasteError ? true : undefined}
              aria-describedby={`${hintId}${pasteError ? ` ${errorId}` : ''}`}
              onChange={event => {
                setPasteText(event.target.value)
                if (pasteError) setPasteError(null)
              }}
              placeholder={'Received: from mail.example.net (mail.example.net [192.0.2.10]) …\nAuthentication-Results: mx.example.org; spf=pass …\nFrom: "Example" <sender@example.net>'}
            />
            {pasteError && (
              <span id={errorId} className="field__error" role="alert">
                {pasteError}
              </span>
            )}
            <span className="field__hint">{new Blob([pasteText]).size.toLocaleString()} bytes</span>
          </div>
          <div className="cluster">
            <button type="button" className="button button--primary" disabled={isBusy} onClick={analysePaste}>
              <Play size={18} aria-hidden="true" /> Analyse
            </button>
            <button
              type="button"
              className="button button--secondary"
              disabled={isBusy || !pasteText}
              onClick={() => {
                setPasteText('')
                setPasteError(null)
                setNotice('Text cleared.')
              }}
            >
              <Trash size={16} aria-hidden="true" /> Clear
            </button>
            <button type="button" className="button button--secondary" disabled={isBusy} onClick={loadExample}>
              <FileText size={16} aria-hidden="true" /> Load example
            </button>
            <button type="button" className="button button--secondary" disabled={isBusy} onClick={() => void pasteFromClipboard()}>
              <ClipboardPaste size={16} aria-hidden="true" /> Paste from clipboard
            </button>
          </div>
        </div>
      )}
      <p role="status" aria-live="polite" className="small muted" style={{ marginTop: 'var(--space-3)', marginBottom: 0 }}>
        {notice}
      </p>
    </section>
  )
}
