import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AnalysisOptions } from '../../core/analysis/types'
import type { DnsResolver } from '../../core/dns/types'
import type { EmailMessage } from '../../core/email/models/email'
import { DEFAULT_LIMITS, type ParseOutcome, type ParseProgress, type ResourceLimits } from '../../core/email/parsers/types'
import type { AnalysisService } from '../../services/types'
import { useSettings } from '../settings/context'
import type { Settings } from '../settings/schema'
import { AnalysisContext, type AnalysisContextValue, type AnalysisError, type AnalysisInputMode, type AnalysisResultTab, type AnalysisSession, type AnalysisViewState } from './context'
import { describeError, isAbortError } from './errors'

export function limitsFromSettings(settings: Settings): ResourceLimits {
  return {
    ...DEFAULT_LIMITS,
    maxUrls: settings.limits.maxUrls,
    maxMessages: settings.limits.maxMessages,
    maxParseMs: settings.limits.timeoutSeconds * 1000,
  }
}

export function analysisOptionsFromSettings(settings: Settings, trustedTopHops?: number): AnalysisOptions {
  return {
    trustBoundary: {
      trustedTopHops: trustedTopHops ?? settings.trustBoundary.trustedTopHops,
      trustedHostSuffixes: [...settings.trustBoundary.trustedHostSuffixes],
      trustedAuthservIds: [...settings.trustBoundary.trustedAuthservIds],
    },
    maxUrls: settings.limits.maxUrls,
  }
}

/** Containers list several entries; only the selected one is parsed into `messages`. */
export function isContainerOutcome(outcome: ParseOutcome): boolean {
  return outcome.entries.length > 1 || outcome.messages.length > 1
}

type InputSource = { kind: 'file'; file: File } | { kind: 'text'; text: string; label: string }

const INITIAL_VIEW: AnalysisViewState = {
  headerQuery: '', headerShowAll: false, headerAnomaliesOnly: false,
  routingOrder: 'chronological', findingsSeverity: 'all', findingsCategory: 'all',
  urlQuery: '', urlsOnlyIndicators: false, rawWrap: true,
  containerQuery: '', containerFolder: '', containerPage: 0,
}

function outcomeFailure(outcome: ParseOutcome): AnalysisError {
  const problems = [...outcome.errors, ...outcome.warnings.filter(w => w.severity === 'error')].map(w => w.message)
  return {
    title: 'The input could not be parsed',
    message: problems[0] ?? `No messages could be extracted (detected format: ${outcome.format}).`,
    recovery: [
      'Check that the file is a complete, uncorrupted email file.',
      'If you have the message open in a mail client, export or save it as .eml and try again.',
      'Alternatively, copy the raw headers ("Show original" / "View source") and paste them.',
    ],
  }
}

interface ProviderProps {
  children: ReactNode
  /** Injectable for tests; defaults to the worker-backed service. */
  service?: AnalysisService
}

export function AnalysisProvider({ children, service: injected }: ProviderProps) {
  const { settings } = useSettings()
  const [session, setSession] = useState<AnalysisSession>({ status: 'idle' })
  const [pasteText, setPasteText] = useState('')
  const [inputMode, setInputMode] = useState<AnalysisInputMode>('file')
  const [resultTab, setResultTab] = useState<AnalysisResultTab>('overview')
  const [view, setView] = useState<AnalysisViewState>(INITIAL_VIEW)
  const updateView = useCallback((change: Partial<AnalysisViewState>) => setView(current => ({ ...current, ...change })), [])
  const serviceRef = useRef<AnalysisService | null>(injected ?? null)
  const controllerRef = useRef<AbortController | null>(null)
  /** The current input, kept in memory only so container entries can be re-parsed on selection. */
  const sourceRef = useRef<InputSource | null>(null)
  const generationRef = useRef(0)
  const sessionRef = useRef(session)
  sessionRef.current = session
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  // Loaded on demand so the parsers and analysis engine stay out of the initial bundle.
  const getService = useCallback(async (): Promise<AnalysisService> => {
    if (!serviceRef.current) {
      const { createAnalysisService } = await import('../../services/analysisService')
      serviceRef.current ??= createAnalysisService()
    }
    return serviceRef.current
  }, [])

  useEffect(() => () => {
    controllerRef.current?.abort()
    serviceRef.current?.cancel()
  }, [])

  const begin = useCallback(() => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    generationRef.current += 1
    return { controller, generation: generationRef.current }
  }, [])

  const isCurrent = (generation: number) => generation === generationRef.current

  const runAnalysis = useCallback(
    async (outcome: ParseOutcome, messageIndex: number, base: Partial<AnalysisSession>, trustedTopHops?: number) => {
      const message: EmailMessage | undefined = outcome.messages[messageIndex]
      if (!message) return
      const { controller, generation } = begin()
      setSession(current => ({
        ...current,
        ...base,
        status: 'analysing',
        outcome,
        messageIndex,
        message,
        result: undefined,
        error: undefined,
        verificationError: undefined,
        trustedTopHops,
        progress: { stage: 'Analysing message' },
      }))
      try {
        const result = await (await getService()).analyse(
          message,
          analysisOptionsFromSettings(settingsRef.current, trustedTopHops),
          { signal: controller.signal, onProgress: progress => isCurrent(generation) && setSession(s => ({ ...s, progress })) },
        )
        if (!isCurrent(generation)) return
        setSession(current => ({ ...current, status: 'done', result, progress: undefined }))
      } catch (error) {
        if (!isCurrent(generation)) return
        if (isAbortError(error)) {
          setSession(current => ({ ...current, status: 'selecting', progress: undefined, notice: 'Analysis cancelled.' }))
          return
        }
        setSession(current => ({ ...current, status: 'error', progress: undefined, error: describeError(error, 'analyse') }))
      }
    },
    [begin, getService],
  )

  const handleOutcome = useCallback(
    async (outcome: ParseOutcome, generation: number) => {
      if (!isCurrent(generation)) return
      if (isContainerOutcome(outcome)) {
        setSession(current => ({ ...current, status: 'selecting', outcome, progress: undefined, selectedEntry: undefined }))
        return
      }
      if (outcome.status === 'failed' || outcome.messages.length === 0) {
        setSession(current => ({ ...current, status: 'error', outcome, progress: undefined, error: outcomeFailure(outcome) }))
        return
      }
      await runAnalysis(outcome, 0, { selectedEntry: 0 })
    },
    [runAnalysis],
  )

  const parseSource = useCallback(
    async (source: InputSource, controller: AbortController, generation: number, entryPosition?: number) => {
      const call = {
        signal: controller.signal,
        entryPosition,
        onProgress: (progress: ParseProgress) => isCurrent(generation) && setSession(s => ({ ...s, progress })),
      }
      const limits = limitsFromSettings(settingsRef.current)
      const service = await getService()
      return source.kind === 'file'
        ? service.parseFile(source.file, limits, call)
        : service.parseText(source.text, source.label, limits, call)
    },
    [getService],
  )

  const analyseFile = useCallback(
    async (file: File) => {
      const { controller, generation } = begin()
      setView(INITIAL_VIEW)
      sourceRef.current = { kind: 'file', file }
      setSession({
        status: 'parsing',
        input: { kind: 'file', name: file.name, size: file.size, reportedType: file.type || undefined },
        progress: { stage: 'Reading file' },
      })
      try {
        const outcome = await parseSource(sourceRef.current, controller, generation)
        await handleOutcome(outcome, generation)
      } catch (error) {
        if (!isCurrent(generation)) return
        if (isAbortError(error)) {
          sourceRef.current = null
          setSession({ status: 'idle', notice: `Import of ${file.name} was cancelled. Nothing was kept.` })
          return
        }
        setSession(current => ({ ...current, status: 'error', progress: undefined, error: describeError(error, 'parse') }))
      }
    },
    [begin, parseSource, handleOutcome],
  )

  const analyseText = useCallback(
    async (text: string, label: string, sampleId?: string) => {
      const { controller, generation } = begin()
      setView(INITIAL_VIEW)
      sourceRef.current = { kind: 'text', text, label }
      setSession({
        status: 'parsing',
        input: { kind: sampleId ? 'sample' : 'paste', name: label, size: new Blob([text]).size, sampleId },
        progress: { stage: 'Parsing headers' },
      })
      try {
        const outcome = await parseSource(sourceRef.current, controller, generation)
        await handleOutcome(outcome, generation)
      } catch (error) {
        if (!isCurrent(generation)) return
        if (isAbortError(error)) {
          sourceRef.current = null
          setSession({ status: 'idle', notice: 'Analysis cancelled.' })
          return
        }
        setSession(current => ({ ...current, status: 'error', progress: undefined, error: describeError(error, 'parse') }))
      }
    },
    [begin, parseSource, handleOutcome],
  )

  const selectEntry = useCallback(
    async (position: number) => {
      const outcome = sessionRef.current.outcome
      if (!outcome) return
      setView(current => ({ ...INITIAL_VIEW, containerQuery: current.containerQuery, containerFolder: current.containerFolder, containerPage: current.containerPage }))
      const trusted = sessionRef.current.trustedTopHops
      const entry = outcome.entries[position]
      if (outcome.selectedEntry === position && entry?.messageIndex !== undefined && outcome.messages[entry.messageIndex]) {
        await runAnalysis(outcome, entry.messageIndex, { notice: undefined, selectedEntry: position }, trusted)
        return
      }
      const source = sourceRef.current
      if (!source) return
      const { controller, generation } = begin()
      setSession(current => ({
        ...current,
        status: 'parsing',
        selectedEntry: position,
        message: undefined,
        messageIndex: undefined,
        result: undefined,
        notice: undefined,
        progress: { stage: `Parsing message ${position + 1}` },
      }))
      try {
        const next = await parseSource(source, controller, generation, position)
        if (!isCurrent(generation)) return
        const parsed = next.entries[position]
        const index = parsed?.messageIndex ?? (next.messages.length === 1 ? 0 : undefined)
        if (index === undefined || !next.messages[index]) {
          setSession(current => ({
            ...current,
            status: 'selecting',
            outcome: next.entries.length > 0 ? next : current.outcome,
            progress: undefined,
            notice: `Message ${position + 1} could not be parsed: ${parsed?.error ?? next.errors[0]?.message ?? 'no message was extracted'}. Choose another message.`,
          }))
          return
        }
        await runAnalysis(next, index, { selectedEntry: position }, trusted)
      } catch (error) {
        if (!isCurrent(generation)) return
        setSession(current => ({
          ...current,
          status: 'selecting',
          progress: undefined,
          notice: isAbortError(error) ? 'Cancelled. Choose a message to analyse.' : `Message ${position + 1} could not be parsed: ${describeError(error, 'parse').message}`,
        }))
      }
    },
    [begin, parseSource, runAnalysis],
  )

  const setTrustedTopHops = useCallback(
    async (value: number) => {
      const { outcome, messageIndex } = sessionRef.current
      if (!outcome || messageIndex === undefined) return
      await runAnalysis(outcome, messageIndex, {}, value)
    },
    [runAnalysis],
  )

  const verifyOnline = useCallback(
    async (resolver: DnsResolver) => {
      const { message, result } = sessionRef.current
      if (!message || !result) return
      const { controller, generation } = begin()
      setSession(current => ({ ...current, status: 'verifying', verificationError: undefined, progress: { stage: `Querying DNS via ${resolver.label}` } }))
      try {
        const verified = await (await getService()).verifyOnline(message, result, resolver, controller.signal)
        if (!isCurrent(generation)) return
        setSession(current => ({ ...current, status: 'done', result: verified.result, progress: undefined }))
      } catch (error) {
        if (!isCurrent(generation)) return
        const cancelled = isAbortError(error)
        setSession(current => ({
          ...current,
          status: 'done',
          progress: undefined,
          verificationError: cancelled
            ? 'Online verification was cancelled. Results remain as reported.'
            : `Online verification could not be completed: ${describeError(error, 'verify').message} The reported results are unchanged and remain unverified.`,
        }))
      }
    },
    [begin, getService],
  )

  const cancel = useCallback(() => {
    const current = sessionRef.current
    controllerRef.current?.abort()
    generationRef.current += 1
    if (current.status === 'verifying') {
      // Only the DNS requests are aborted; the worker is not involved.
      setSession(s => ({ ...s, status: 'done', progress: undefined, verificationError: 'Online verification was cancelled. Results remain as reported.' }))
      return
    }
    serviceRef.current?.cancel()
    if (current.status === 'parsing' && current.outcome && isContainerOutcome(current.outcome)) {
      setSession({ ...current, status: 'selecting', progress: undefined, selectedEntry: undefined, notice: 'Cancelled. Choose a message to analyse.' })
    } else if (current.status === 'parsing') {
      sourceRef.current = null
      setSession({ status: 'idle', notice: 'Cancelled. Nothing from the cancelled input was kept.' })
    } else if (current.status === 'analysing') {
      const container = current.outcome && isContainerOutcome(current.outcome)
      if (!container) sourceRef.current = null
      setSession(container
        ? { ...current, status: 'selecting', message: undefined, messageIndex: undefined, result: undefined, progress: undefined, notice: 'Analysis cancelled. Choose a message to analyse.' }
        : { status: 'idle', notice: 'Analysis cancelled. Nothing was kept.' })
    }
  }, [])

  const reset = useCallback(() => {
    controllerRef.current?.abort()
    generationRef.current += 1
    if (sessionRef.current.status !== 'idle' && sessionRef.current.status !== 'done' && sessionRef.current.status !== 'error') {
      serviceRef.current?.cancel()
    }
    sourceRef.current = null
    setSession({ status: 'idle' })
    setPasteText('')
    setView(INITIAL_VIEW)
  }, [])

  const value = useMemo<AnalysisContextValue>(
    () => ({
      session,
      inputMode,
      setInputMode,
      resultTab,
      setResultTab,
      view,
      updateView,
      pasteText,
      setPasteText,
      analyseFile,
      analyseText,
      selectEntry,
      setTrustedTopHops,
      verifyOnline,
      cancel,
      reset,
      isBusy: session.status === 'parsing' || session.status === 'analysing' || session.status === 'verifying',
    }),
    [session, inputMode, resultTab, view, updateView, pasteText, analyseFile, analyseText, selectEntry, setTrustedTopHops, verifyOnline, cancel, reset],
  )

  return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>
}
