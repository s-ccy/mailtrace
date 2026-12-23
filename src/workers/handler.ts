import { analyseMessage } from '../core/analysis/index'
import { parseSource, parseTextInput } from '../core/email/parsers/index'
import { ParseError, byteSourceFromBlob } from '../core/email/parsers/types'
import type { ParseProgress } from '../core/email/parsers/types'
import type { WorkerRequest, WorkerResponse } from '../services/types'

const PROGRESS_INTERVAL_MS = 100

function throttledProgress(requestId: string, post: (response: WorkerResponse) => void): (progress: ParseProgress) => void {
  let last = 0
  let lastStage = ''
  return progress => {
    const now = Date.now()
    if (progress.stage === lastStage && now - last < PROGRESS_INTERVAL_MS) return
    last = now
    lastStage = progress.stage
    post({ type: 'progress', requestId, progress })
  }
}

/**
 * Handles one worker request. Shared by the Web Worker entry point and the in-thread
 * fallback service so both behave identically. Never throws; failures become 'error' responses.
 */
export async function handleWorkerRequest(request: WorkerRequest, post: (response: WorkerResponse) => void, signal?: AbortSignal): Promise<void> {
  const { requestId } = request
  try {
    switch (request.type) {
      case 'parse-file': {
        const outcome = await parseSource(byteSourceFromBlob(request.file, request.filename), {
          limits: request.limits,
          filename: request.filename,
          entryPosition: request.entryPosition,
          signal,
          onProgress: throttledProgress(requestId, post),
        })
        post({ type: 'parsed', requestId, outcome })
        return
      }
      case 'parse-text': {
        const outcome = await parseTextInput(request.text, {
          limits: request.limits,
          label: request.label,
          signal,
          onProgress: throttledProgress(requestId, post),
        })
        post({ type: 'parsed', requestId, outcome })
        return
      }
      case 'analyse': {
        post({ type: 'progress', requestId, progress: { stage: 'Analysing message' } })
        const result = analyseMessage(request.message, request.options)
        post({ type: 'analysed', requestId, result })
        return
      }
      default: {
        const unknown = request as { type?: unknown }
        post({ type: 'error', requestId, code: 'worker.unknown-request', message: `Unknown request type "${String(unknown.type)}".` })
      }
    }
  } catch (error) {
    post({
      type: 'error',
      requestId,
      code: error instanceof ParseError ? error.code : 'worker.internal',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
