import { applyVerification } from '../core/analysis/index'
import type { AnalysisOptions, AnalysisResult, IndependentVerification } from '../core/analysis/types'
import { verifyIndependently } from '../core/analysis/verification/index'
import type { DnsResolver } from '../core/dns/types'
import type { EmailMessage } from '../core/email/models/email'
import { DEFAULT_LIMITS } from '../core/email/parsers/types'
import type { ParseOutcome, ResourceLimits } from '../core/email/parsers/types'
import { handleWorkerRequest } from '../workers/handler'
import type { AnalysisService, ServiceCallOptions, WorkerRequest, WorkerResponse } from './types'

/** Error raised by the analysis service; `code` is stable for UI handling. */
export class AnalysisServiceError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'AnalysisServiceError'
    this.code = code
  }
}

/** Minimal Worker surface used by the service (lets tests inject a fake worker). */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void
  terminate(): void
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
}

export interface AnalysisServiceConfig {
  createWorker?: () => WorkerLike
  /** Extra time allowed beyond `maxParseMs` before the worker is forcibly terminated. */
  graceMs?: number
}

/** Extra wall-clock time so the parser's own (graceful) time limit normally fires first. */
const DEFAULT_GRACE_MS = 5_000

const cancelledError = () => new AnalysisServiceError('cancelled', 'The operation was cancelled.')
const interruptedError = () => new AnalysisServiceError('interrupted', 'The operation was interrupted because the background worker was stopped. Please try again.')

let requestCounter = 0
function nextRequestId(): string {
  requestCounter++
  return `req-${requestCounter}-${Date.now().toString(36)}`
}

async function verifyOnMainThread(message: EmailMessage, result: AnalysisResult, resolver: DnsResolver, signal?: AbortSignal): Promise<{ verification: IndependentVerification; result: AnalysisResult }> {
  if (signal?.aborted) throw cancelledError()
  const verification = await verifyIndependently(message, result, { resolver, signal })
  return { verification, result: applyVerification(result, verification, message) }
}

function defaultWorkerFactory(): WorkerLike {
  return new Worker(new URL('../workers/analysis.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike
}

interface Pending {
  expect: 'parsed' | 'analysed'
  resolve: (value: ParseOutcome | AnalysisResult) => void
  reject: (error: Error) => void
  onProgress?: ServiceCallOptions['onProgress']
  cleanup: () => void
}

/**
 * Creates the analysis service backed by a Web Worker. Cancellation (cancel() or an AbortSignal)
 * and timeouts terminate the worker, which is recreated lazily for the next request.
 * Falls back to the in-thread service when Web Workers are unavailable.
 */
export function createAnalysisService(config: AnalysisServiceConfig = {}): AnalysisService {
  if (!config.createWorker && typeof Worker === 'undefined') return createInlineAnalysisService()
  const createWorker = config.createWorker ?? defaultWorkerFactory
  const graceMs = config.graceMs ?? DEFAULT_GRACE_MS
  const pending = new Map<string, Pending>()
  let worker: WorkerLike | undefined

  const stopWorker = (reasonFor: (requestId: string) => Error) => {
    worker?.terminate()
    worker = undefined
    for (const [requestId, entry] of [...pending]) {
      pending.delete(requestId)
      entry.cleanup()
      entry.reject(reasonFor(requestId))
    }
  }

  const ensureWorker = (): WorkerLike => {
    if (worker) return worker
    const created = createWorker()
    created.onmessage = event => {
      const response = event.data
      const entry = pending.get(response.requestId)
      if (!entry) return
      if (response.type === 'progress') {
        entry.onProgress?.(response.progress)
        return
      }
      pending.delete(response.requestId)
      entry.cleanup()
      if (response.type === 'error') entry.reject(new AnalysisServiceError(response.code, response.message))
      else if (response.type === 'parsed' && entry.expect === 'parsed') entry.resolve(response.outcome)
      else if (response.type === 'analysed' && entry.expect === 'analysed') entry.resolve(response.result)
      else entry.reject(new AnalysisServiceError('worker.protocol', `Unexpected worker response "${response.type}".`))
    }
    created.onerror = event => {
      event.preventDefault?.()
      const detail = event.message ? ` (${event.message})` : ''
      stopWorker(() => new AnalysisServiceError('worker.crashed', `The background worker failed${detail}. The input may be too large or malformed.`))
    }
    worker = created
    return created
  }

  function send<T extends ParseOutcome | AnalysisResult>(request: WorkerRequest, expect: Pending['expect'], timeoutMs: number, call: ServiceCallOptions = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (call.signal?.aborted) {
        reject(cancelledError())
        return
      }
      const { requestId } = request
      let timer: ReturnType<typeof setTimeout> | undefined
      const onAbort = () => stopWorker(id => (id === requestId ? cancelledError() : interruptedError()))
      const cleanup = () => {
        if (timer !== undefined) clearTimeout(timer)
        call.signal?.removeEventListener('abort', onAbort)
      }
      pending.set(requestId, { expect, resolve: value => resolve(value as T), reject, onProgress: call.onProgress, cleanup })
      call.signal?.addEventListener('abort', onAbort, { once: true })
      if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        timer = setTimeout(() => {
          stopWorker(id => (id === requestId
            ? new AnalysisServiceError('timeout', `The operation took longer than ${Math.round(timeoutMs / 1000)} seconds and was stopped. Try a smaller file, fewer messages, or raise the time limit in settings.`)
            : interruptedError()))
        }, timeoutMs)
      }
      try {
        ensureWorker().postMessage(request)
      } catch (error) {
        pending.delete(requestId)
        cleanup()
        reject(new AnalysisServiceError('worker.unavailable', `The background worker could not be started: ${error instanceof Error ? error.message : String(error)}`))
      }
    })
  }

  return {
    parseFile(file: File, limits: ResourceLimits, options?: ServiceCallOptions) {
      return send<ParseOutcome>({ type: 'parse-file', requestId: nextRequestId(), file, filename: file.name, limits, entryPosition: options?.entryPosition }, 'parsed', limits.maxParseMs + graceMs, options)
    },
    parseText(text: string, label: string, limits: ResourceLimits, options?: ServiceCallOptions) {
      return send<ParseOutcome>({ type: 'parse-text', requestId: nextRequestId(), text, label, limits }, 'parsed', limits.maxParseMs + graceMs, options)
    },
    analyse(message: EmailMessage, options: AnalysisOptions, call?: ServiceCallOptions) {
      return send<AnalysisResult>({ type: 'analyse', requestId: nextRequestId(), message, options }, 'analysed', DEFAULT_LIMITS.maxParseMs, call)
    },
    verifyOnline: verifyOnMainThread,
    cancel() {
      stopWorker(() => cancelledError())
    },
  }
}

/**
 * In-thread fallback with the same behaviour as the worker service (used in tests/jsdom or when
 * Web Workers are unavailable). CPU-bound work cannot be pre-empted here; cancellation takes
 * effect at the parser's next checkpoint.
 */
export function createInlineAnalysisService(): AnalysisService {
  const controllers = new Set<AbortController>()

  function run<T extends ParseOutcome | AnalysisResult>(request: WorkerRequest, expect: Pending['expect'], call: ServiceCallOptions = {}): Promise<T> {
    if (call.signal?.aborted) return Promise.reject(cancelledError())
    const controller = new AbortController()
    controllers.add(controller)
    const onAbort = () => controller.abort()
    call.signal?.addEventListener('abort', onAbort, { once: true })
    return new Promise<T>((resolve, reject) => {
      controller.signal.addEventListener('abort', () => reject(cancelledError()), { once: true })
      void handleWorkerRequest(request, response => {
        if (controller.signal.aborted) return
        if (response.type === 'progress') call.onProgress?.(response.progress)
        else if (response.type === 'error') reject(new AnalysisServiceError(response.code, response.message))
        else if (response.type === 'parsed' && expect === 'parsed') resolve(response.outcome as T)
        else if (response.type === 'analysed' && expect === 'analysed') resolve(response.result as T)
      }, controller.signal)
    }).finally(() => {
      controllers.delete(controller)
      call.signal?.removeEventListener('abort', onAbort)
    })
  }

  return {
    parseFile: (file, limits, options) => run<ParseOutcome>({ type: 'parse-file', requestId: nextRequestId(), file, filename: file.name, limits, entryPosition: options?.entryPosition }, 'parsed', options),
    parseText: (text, label, limits, options) => run<ParseOutcome>({ type: 'parse-text', requestId: nextRequestId(), text, label, limits }, 'parsed', options),
    analyse: (message, options, call) => run<AnalysisResult>({ type: 'analyse', requestId: nextRequestId(), message, options }, 'analysed', call),
    verifyOnline: verifyOnMainThread,
    cancel() {
      for (const controller of controllers) controller.abort()
      controllers.clear()
    },
  }
}
