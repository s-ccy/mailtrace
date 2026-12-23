import { lazy, type ComponentType, type ReactNode } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import type { AnalysisService } from '../services/types'
import { SettingsProvider } from './settings/SettingsProvider'
import { AnalysisProvider } from './analysis/AnalysisProvider'
import { AppLayout } from './layout/AppLayout'
import { OverviewPage } from '../features/overview/OverviewPage'
import { NotFoundPage } from '../features/NotFoundPage'

function lazyPage<M>(loader: () => Promise<M>, pick: (module: M) => ComponentType) {
  return lazy(async () => ({ default: pick(await loader()) }))
}

const AnalyserPage = lazyPage(() => import('../features/analyser/AnalyserPage'), m => m.AnalyserPage)
const SampleLibraryPage = lazyPage(() => import('../features/samples/SampleLibraryPage'), m => m.SampleLibraryPage)
const ComparePage = lazyPage(() => import('../features/compare/ComparePage'), m => m.ComparePage)
const LearnHomePage = lazyPage(() => import('../features/learn/LearnHomePage'), m => m.LearnHomePage)
const PathPage = lazyPage(() => import('../features/learn/PathPage'), m => m.PathPage)
const ChapterPage = lazyPage(() => import('../features/learn/ChapterPage'), m => m.ChapterPage)
const GlossaryPage = lazyPage(() => import('../features/learn/GlossaryPage'), m => m.GlossaryPage)
const TrainingHubPage = lazyPage(() => import('../features/training/TrainingHubPage'), m => m.TrainingHubPage)
const LabListPage = lazyPage(() => import('../features/training/LabPages'), m => m.LabListPage)
const LabDetailPage = lazyPage(() => import('../features/training/LabPages'), m => m.LabDetailPage)
const GuidedPage = lazyPage(() => import('../features/training/GuidedPage'), m => m.GuidedPage)
const CaseListPage = lazyPage(() => import('../features/training/CasePages'), m => m.CaseListPage)
const CaseDetailPage = lazyPage(() => import('../features/training/CasePages'), m => m.CaseDetailPage)
const HelpPage = lazyPage(() => import('../features/help/HelpPage'), m => m.HelpPage)
const SettingsPage = lazyPage(() => import('../features/settings/SettingsPage'), m => m.SettingsPage)

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<OverviewPage />} />
        <Route path="analyser" element={<AnalyserPage />} />
        <Route path="analyser/samples" element={<SampleLibraryPage />} />
        <Route path="analyser/compare" element={<ComparePage />} />
        <Route path="learn" element={<LearnHomePage />} />
        <Route path="learn/glossary" element={<GlossaryPage />} />
        <Route path="learn/:pathId" element={<PathPage />} />
        <Route path="learn/:pathId/:chapterId" element={<ChapterPage />} />
        <Route path="training" element={<TrainingHubPage />} />
        <Route path="training/lab" element={<LabListPage />} />
        <Route path="training/lab/:id" element={<LabDetailPage />} />
        <Route path="training/guided" element={<GuidedPage />} />
        <Route path="training/cases" element={<CaseListPage />} />
        <Route path="training/cases/:id" element={<CaseDetailPage />} />
        <Route path="help" element={<HelpPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export function AppProviders({ children, service }: { children: ReactNode; service?: AnalysisService }) {
  return (
    <SettingsProvider>
      <AnalysisProvider service={service}>{children}</AnalysisProvider>
    </SettingsProvider>
  )
}

export function App({ service }: { service?: AnalysisService }) {
  return (
    <AppProviders service={service}>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </AppProviders>
  )
}
