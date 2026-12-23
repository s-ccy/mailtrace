import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AnalysisOptions } from '../../../src/core/analysis/types'
import { DEFAULT_LIMITS } from '../../../src/core/email/parsers/types'
import type { ParseOutcome } from '../../../src/core/email/parsers/types'
import { AnalysisServiceError, createAnalysisService, createInlineAnalysisService } from '../../../src/services/analysisService'
import type { WorkerLike } from '../../../src/services/analysisService'
import type { WorkerRequest, WorkerResponse } from '../../../src/services/types'
import { handleWorkerRequest } from '../../../src/workers/handler'
import { buildPst, simpleMessage } from '../../fixtures/builders/pst'

const OPTIONS: AnalysisOptions = {
  trustBoundary: { trustedTopHops: 0, trustedHostSuffixes: [], trustedAuthservIds: [] },
  maxUrls: 200,
  now: '2025-04-01T12:00:00.000Z',
}

const HEADERS = [
  'Received: from mx.example.net (mx.example.net [192.0.2.10]) by mail.example.org; Fri, 1 Mar 2024 10:00:02 +0000',
  'From: Alice <alice@example.net>',
  'To: bob@example.org',
  'Subject: Hello',
  'Date: Fri, 1 Mar 2024 10:00:00 +0000',
  'Message-ID: <s1@example.net>',
].join('\r\n')

function collect() {
  const responses: WorkerResponse[] = []
  return { responses, post: (response: WorkerResponse) => responses.push(response) }
}

describe('worker request handler', () => {
  it('parses pasted text and analyses the message', async () => {
    const { responses, post } = collect()
    await handleWorkerRequest({ type: 'parse-text', requestId: 'r1', text: HEADERS, label: 'paste', limits: DEFAULT_LIMITS }, post)
    const parsed = responses.find(r => r.type === 'parsed')
    expect(parsed?.type === 'parsed' && parsed.outcome.status).toBe('success')
    const message = (parsed as Extract<WorkerResponse, { type: 'parsed' }>).outcome.messages[0]

    const analysed = collect()
    await handleWorkerRequest({ type: 'analyse', requestId: 'r2', message, options: OPTIONS }, analysed.post)
    expect(analysed.responses[0]).toMatchObject({ type: 'progress', requestId: 'r2' })
    expect(analysed.responses.at(-1)?.type).toBe('analysed')
  })

  it('parses a container file and the requested entry, reporting progress', async () => {
    const bytes = await buildPst({ folders: [{ name: 'Inbox', messages: [simpleMessage('One'), simpleMessage('Two')] }] })
    const file = new Blob([bytes as Uint8Array<ArrayBuffer>])
    const { responses, post } = collect()
    await handleWorkerRequest({ type: 'parse-file', requestId: 'r3', file, filename: 'box.pst', limits: DEFAULT_LIMITS, entryPosition: 1 }, post)
    expect(responses.some(r => r.type === 'progress')).toBe(true)
    const last = responses.at(-1) as Extract<WorkerResponse, { type: 'parsed' }>
    expect(last.type).toBe('parsed')
    expect(last.outcome.selectedEntry).toBe(1)
    expect(last.outcome.messages[0].subject).toBe('Two')
  })

  it('turns unexpected failures into error responses', async () => {
    const { responses, post } = collect()
    await handleWorkerRequest({ type: 'bogus', requestId: 'r4' } as unknown as WorkerRequest, post)
    expect(responses[0]).toMatchObject({ type: 'error', code: 'worker.unknown-request' })
  })
})

describe('inline analysis service', () => {
  it('parses files and text and supports entry selection', async () => {
    const service = createInlineAnalysisService()
    const text = await service.parseText(HEADERS, 'paste', DEFAULT_LIMITS)
    expect(text.messages[0].subject).toBe('Hello')
    const mbox = 'From a@b.c Fri Mar  1 10:00:00 2024\nSubject: A\nFrom: a@b.c\n\nx\n\nFrom a@b.c Fri Mar  1 10:00:00 2024\nSubject: B\nFrom: a@b.c\n\ny\n'
    const outcome = await service.parseFile(new File([mbox], 'box.mbox'), DEFAULT_LIMITS, { entryPosition: 1 })
    expect(outcome.messages[0].subject).toBe('B')
    const result = await service.analyse(text.messages[0], OPTIONS)
    expect(result).toBeTruthy()
  })

  it('rejects with a cancellation error when aborted', async () => {
    const service = createInlineAnalysisService()
    const controller = new AbortController()
    controller.abort()
    await expect(service.parseText(HEADERS, 'paste', DEFAULT_LIMITS, { signal: controller.signal })).rejects.toMatchObject({ code: 'cancelled' })
  })
})

class FakeWorker implements WorkerLike {
  static instances: FakeWorker[] = []
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  posted: WorkerRequest[] = []
  terminated = false
  constructor() {
    FakeWorker.instances.push(this)
  }
  postMessage(message: WorkerRequest): void {
    this.posted.push(message)
  }
  terminate(): void {
    this.terminated = true
  }
  reply(response: WorkerResponse): void {
    this.onmessage?.({ data: response } as MessageEvent<WorkerResponse>)
  }
}

describe('worker-backed analysis service', () => {
  afterEach(() => {
    FakeWorker.instances = []
    vi.useRealTimers()
  })

  const outcome = { status: 'success', messages: [] } as unknown as ParseOutcome

  it('routes responses by request id and forwards progress', async () => {
    const service = createAnalysisService({ createWorker: () => new FakeWorker() })
    const progress = vi.fn()
    const promise = service.parseFile(new File(['x'], 'a.eml'), DEFAULT_LIMITS, { onProgress: progress, entryPosition: 2 })
    const worker = FakeWorker.instances[0]
    const request = worker.posted[0] as Extract<WorkerRequest, { type: 'parse-file' }>
    expect(request.entryPosition).toBe(2)
    worker.reply({ type: 'progress', requestId: request.requestId, progress: { stage: 'Reading' } })
    worker.reply({ type: 'parsed', requestId: 'other', outcome })
    worker.reply({ type: 'parsed', requestId: request.requestId, outcome })
    await expect(promise).resolves.toBe(outcome)
    expect(progress).toHaveBeenCalledWith({ stage: 'Reading' })
  })

  it('cancel() terminates the worker, rejects pending work and recreates the worker lazily', async () => {
    const service = createAnalysisService({ createWorker: () => new FakeWorker() })
    const promise = service.parseText('x', 'paste', DEFAULT_LIMITS)
    service.cancel()
    await expect(promise).rejects.toMatchObject({ code: 'cancelled' })
    expect(FakeWorker.instances[0].terminated).toBe(true)
    const next = service.parseText('y', 'paste', DEFAULT_LIMITS)
    expect(FakeWorker.instances).toHaveLength(2)
    const second = FakeWorker.instances[1]
    second.reply({ type: 'parsed', requestId: second.posted[0].requestId, outcome })
    await expect(next).resolves.toBe(outcome)
  })

  it('an AbortSignal cancels its own request and interrupts the others', async () => {
    const service = createAnalysisService({ createWorker: () => new FakeWorker() })
    const controller = new AbortController()
    const mine = service.parseText('x', 'paste', DEFAULT_LIMITS, { signal: controller.signal })
    const other = service.parseText('y', 'paste', DEFAULT_LIMITS)
    controller.abort()
    await expect(mine).rejects.toMatchObject({ code: 'cancelled' })
    await expect(other).rejects.toMatchObject({ code: 'interrupted' })
  })

  it('times out and terminates a stuck worker', async () => {
    vi.useFakeTimers()
    const service = createAnalysisService({ createWorker: () => new FakeWorker(), graceMs: 0 })
    const promise = service.parseText('x', 'paste', { ...DEFAULT_LIMITS, maxParseMs: 1000 })
    const assertion = expect(promise).rejects.toMatchObject({ code: 'timeout' })
    vi.advanceTimersByTime(1001)
    await assertion
    expect(FakeWorker.instances[0].terminated).toBe(true)
  })

  it('reports worker crashes and worker error responses', async () => {
    const service = createAnalysisService({ createWorker: () => new FakeWorker() })
    const crashed = service.parseText('x', 'paste', DEFAULT_LIMITS)
    FakeWorker.instances[0].onerror?.({ message: 'boom', preventDefault: () => undefined } as unknown as ErrorEvent)
    await expect(crashed).rejects.toMatchObject({ code: 'worker.crashed' })

    const failing = service.parseText('x', 'paste', DEFAULT_LIMITS)
    const worker = FakeWorker.instances[1]
    worker.reply({ type: 'error', requestId: worker.posted[0].requestId, code: 'pst.password', message: 'Password protected' })
    const error = await failing.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AnalysisServiceError)
    expect(error).toMatchObject({ code: 'pst.password', message: 'Password protected' })
  })

  it('falls back to the inline service when Worker is unavailable', async () => {
    const original = globalThis.Worker
    // jsdom has no Worker; make the absence explicit for the test.
    ;(globalThis as { Worker?: unknown }).Worker = undefined
    try {
      const service = createAnalysisService()
      const outcome = await service.parseText(HEADERS, 'paste', DEFAULT_LIMITS)
      expect(outcome.status).toBe('success')
    } finally {
      ;(globalThis as { Worker?: unknown }).Worker = original
    }
  })
})
