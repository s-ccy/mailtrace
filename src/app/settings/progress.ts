import { z } from 'zod'
import { safeStorage } from './schema'

export const PROGRESS_STORAGE_KEY = 'mailtrace.progress.v1'

export interface LearningProgress {
  /** Chapter IDs marked complete, with ISO completion time. */
  chapters: Record<string, string>
}

export const EMPTY_PROGRESS: LearningProgress = { chapters: {} }

const progressSchema = z.object({
  chapters: z.record(z.string().max(100), z.string().max(40)).catch({}),
})

export function loadProgress(storage: Storage | undefined = safeStorage()): LearningProgress {
  if (!storage) return { chapters: {} }
  try {
    const raw = storage.getItem(PROGRESS_STORAGE_KEY)
    if (!raw) return { chapters: {} }
    const parsed = progressSchema.safeParse(JSON.parse(raw))
    return parsed.success ? { chapters: { ...parsed.data.chapters } } : { chapters: {} }
  } catch {
    return { chapters: {} }
  }
}

export function saveProgress(progress: LearningProgress, storage: Storage | undefined = safeStorage()): boolean {
  if (!storage) return false
  try {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress))
    return true
  } catch {
    return false
  }
}

export function clearStoredProgress(storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.removeItem(PROGRESS_STORAGE_KEY)
  } catch {
    // Storage unavailable: nothing persisted to clear.
  }
}
