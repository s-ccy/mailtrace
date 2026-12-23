import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from './schema'
import { applyMotion, applyTheme, onSystemThemeChange, resolveTheme, type ResolvedTheme } from './theme'
import { clearStoredProgress, loadProgress, saveProgress, type LearningProgress } from './progress'
import { ProgressContext, SettingsContext, type ProgressContextValue, type SettingsContextValue } from './context'

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings())
  const [persisted, setPersisted] = useState(true)
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => resolveTheme(settings.theme))
  const [progress, setProgress] = useState<LearningProgress>(() =>
    settings.progressTracking ? loadProgress() : { chapters: {} },
  )

  useEffect(() => {
    setResolvedTheme(applyTheme(settings.theme))
    if (settings.theme !== 'system') return undefined
    return onSystemThemeChange(() => setResolvedTheme(applyTheme('system')))
  }, [settings.theme])

  useEffect(() => {
    applyMotion(settings.motion)
  }, [settings.motion])

  const settingsRef = useRef(settings)

  const commit = useCallback((next: Settings) => {
    const previous = settingsRef.current
    settingsRef.current = next
    setSettings(next)
    setPersisted(saveSettings(next))
    if (next.progressTracking && !previous.progressTracking) {
      setProgress(memory => ({ chapters: { ...loadProgress().chapters, ...memory.chapters } }))
    }
  }, [])

  const update = useCallback(
    (updater: (current: Settings) => Settings) => commit(updater(settingsRef.current)),
    [commit],
  )

  const resetAll = useCallback(() => {
    commit(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as Settings)
  }, [commit])

  useEffect(() => {
    if (!settings.progressTracking) return
    if (Object.keys(progress.chapters).length === 0) clearStoredProgress()
    else saveProgress(progress)
  }, [progress, settings.progressTracking])

  const setComplete = useCallback(
    (chapterId: string, complete: boolean) => {
      setProgress(current => {
        const chapters = { ...current.chapters }
        if (complete) chapters[chapterId] = new Date().toISOString()
        else delete chapters[chapterId]
        return { chapters }
      })
    },
    [],
  )

  const clearProgress = useCallback(() => {
    clearStoredProgress()
    setProgress({ chapters: {} })
  }, [])

  const settingsValue = useMemo<SettingsContextValue>(
    () => ({ settings, resolvedTheme, persisted, update, resetAll }),
    [settings, resolvedTheme, persisted, update, resetAll],
  )

  const progressValue = useMemo<ProgressContextValue>(
    () => ({
      progress,
      tracking: settings.progressTracking,
      isComplete: (chapterId: string) => Boolean(progress.chapters[chapterId]),
      setComplete,
      clearProgress,
    }),
    [progress, settings.progressTracking, setComplete, clearProgress],
  )

  return (
    <SettingsContext.Provider value={settingsValue}>
      <ProgressContext.Provider value={progressValue}>{children}</ProgressContext.Provider>
    </SettingsContext.Provider>
  )
}
