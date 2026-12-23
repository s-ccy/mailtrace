import type { WorkerRequest, WorkerResponse } from '../services/types'
import { handleWorkerRequest } from './handler'

interface WorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<WorkerRequest>) => void): void
  postMessage(message: WorkerResponse): void
}

/**
 * Analysis Web Worker: parses files/text and runs the analysis engine off the main thread.
 * Cancellation and timeouts are enforced by the service terminating this worker.
 */
const scope = self as unknown as WorkerScope

scope.addEventListener('message', event => {
  void handleWorkerRequest(event.data, response => scope.postMessage(response))
})
