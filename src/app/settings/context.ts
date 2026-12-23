import { createContext, useContext } from 'react'
import type { Settings } from './schema'
import type { ResolvedTheme } from './theme'
import type { LearningProgress } from './progress'

export interface SettingsContextValue {
  settings: Settings
  resolvedTheme: ResolvedTheme
  /** False when the last change could not be saved to local storage. */
  persisted: boolean
  update: (updater: (current: Settings) => Settings) => void
  resetAll: () => void
}

export interface ProgressContextValue {
  progress: LearningProgress
  tracking: boolean
  isComplete: (chapterId: string) => boolean
  setComplete: (chapterId: string, complete: boolean) => void
  clearProgress: () => void
}

export const SettingsContext = createContext<SettingsContextValue | null>(null)
export const ProgressContext = createContext<ProgressContextValue | null>(null)

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext)
  if (!value) throw new Error('useSettings must be used inside <SettingsProvider>')
  return value
}

export function useProgress(): ProgressContextValue {
  const value = useContext(ProgressContext)
  if (!value) throw new Error('useProgress must be used inside <SettingsProvider>')
  return value
}
