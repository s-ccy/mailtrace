import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeftRight, Library, RotateCcw } from 'lucide-react'
import { ANALYSER_SECTIONS } from '../../core/analysis/types'
import { useAnalysis } from '../../app/analysis/context'
import { isContainerOutcome } from '../../app/analysis/AnalysisProvider'
import { Page } from '../../components/Page'
import { getSample } from '../../content/sample-emails'
import { InputPanel, type InputMode } from './InputPanel'
import { ContainerPicker, SessionPanel } from './SessionPanel'
import { ResultsView, type ResultTab } from './ResultsView'

const TABS: readonly ResultTab[] = [...ANALYSER_SECTIONS, 'export']

function isResultTab(value: string | null): value is ResultTab {
  return value !== null && (TABS as readonly string[]).includes(value)
}

export function AnalyserPage() {
  const [params, setParams] = useSearchParams()
  const { session, analyseText, reset, inputMode, setInputMode, resultTab, setResultTab } = useAnalysis()
  const modeParam = params.get('mode')
  const mode: InputMode = modeParam === 'paste' || modeParam === 'file' ? modeParam : inputMode
  const sectionParam = params.get('section')
  const section: ResultTab = isResultTab(sectionParam) ? sectionParam : resultTab
  const sampleParam = params.get('sample')
  const [sampleError, setSampleError] = useState<string | null>(null)

  useEffect(() => {
    if (modeParam === 'file' || modeParam === 'paste') setInputMode(modeParam)
  }, [modeParam, setInputMode])

  useEffect(() => {
    if (isResultTab(sectionParam)) setResultTab(sectionParam)
  }, [sectionParam, setResultTab])

  useEffect(() => {
    if (!sampleParam) return
    const sample = getSample(sampleParam)
    const next = new URLSearchParams(params)
    next.delete('sample')
    setParams(next, { replace: true })
    if (!sample) {
      setSampleError(`The sample “${sampleParam}” does not exist. Choose one from the sample library.`)
      return
    }
    setSampleError(null)
    if (session.input?.sampleId === sample.id && session.status !== 'error') return
    void analyseText(sample.raw, `${sample.name} (fictional sample)`, sample.id)
  }, [sampleParam]) // eslint-disable-line react-hooks/exhaustive-deps

  const setSection = (next: ResultTab) => {
    setResultTab(next)
    const updated = new URLSearchParams(params)
    updated.set('section', next)
    setParams(updated, { replace: true })
  }

  const setMode = (next: InputMode) => {
    setInputMode(next)
    if (modeParam !== null) {
      const updated = new URLSearchParams(params)
      updated.set('mode', next)
      setParams(updated, { replace: true })
    }
  }

  const showInput = session.status === 'idle' || (session.status === 'error' && !session.outcome?.messages.length)
  const showPicker = session.outcome && isContainerOutcome(session.outcome)

  return (
    <Page
      title="Phishing Analyser"
      eyebrow="Investigation"
      lead="Import an email file or paste raw headers. MailTrace explains headers, routing, authentication, sender identity and links — locally, without uploading anything."
      actions={
        <>
          <Link to="/analyser/samples" className="button button--secondary">
            <Library size={16} aria-hidden="true" /> Sample library
          </Link>
          <Link to="/analyser/compare" className="button button--secondary">
            <ArrowLeftRight size={16} aria-hidden="true" /> Compare headers
          </Link>
        </>
      }
    >
      <div className="stack">
        {sampleError && (
          <p role="alert" className="callout callout--warning">
            {sampleError}
          </p>
        )}
        {!session.input && session.notice && (
          <p role="status" className="callout callout--neutral">
            {session.notice}
          </p>
        )}
        {showInput && <InputPanel mode={mode} onModeChange={setMode} />}
        <SessionPanel />
        {showPicker && session.outcome && <ContainerPicker outcome={session.outcome} />}
        {session.result && session.message && (
          <>
            <ResultsView result={session.result} message={session.message} section={section} onSectionChange={setSection} />
            <div className="cluster no-print">
              <button type="button" className="button button--secondary" onClick={reset}>
                <RotateCcw size={16} aria-hidden="true" /> Analyse another email
              </button>
            </div>
          </>
        )}
      </div>
    </Page>
  )
}
