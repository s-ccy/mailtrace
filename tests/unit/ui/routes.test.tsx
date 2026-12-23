import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AppProviders, AppRoutes } from '../../../src/app/App'
import { createInlineAnalysisService } from '../../../src/services/analysisService'
import { LEARNING_PATHS } from '../../../src/content/learning-paths'

function renderAt(path: string) {
  return render(
    <AppProviders service={createInlineAnalysisService()}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProviders>,
  )
}

const firstPath = LEARNING_PATHS[0]

const ROUTES: [string, RegExp][] = [
  ['/', /MailTrace/i],
  ['/analyser', /Phishing Analyser/],
  ['/analyser/samples', /Sample library/],
  ['/analyser/compare', /Header comparison/],
  ['/learn', /Learning Centre/],
  ['/learn/glossary', /Glossary/],
  ['/training', /SOC Training/],
  ['/training/lab', /Phishing laboratory/],
  ['/training/guided', /Guided investigation/],
  ['/training/cases', /Case studies/],
  ['/help', /Help & About/],
  ['/settings', /Settings/],
  ['/does-not-exist', /not found/i],
]

describe('routes', () => {
  it.each(ROUTES)('%s renders its main heading', async (path, heading) => {
    renderAt(path)
    expect(await screen.findByRole('heading', { level: 1, name: heading }, { timeout: 10000 })).toBeInTheDocument()
    expect(document.title).toMatch(/MailTrace/)
  })

  it('renders a learning path page', async () => {
    expect(firstPath).toBeTruthy()
    if (!firstPath) return
    renderAt(`/learn/${firstPath.id}`)
    expect(await screen.findByRole('heading', { level: 1, name: firstPath.title })).toBeInTheDocument()
  })

  it('renders every chapter without errors', async () => {
    for (const path of LEARNING_PATHS) {
      for (const chapter of path.chapters) {
        const { unmount } = renderAt(`/learn/${path.id}/${chapter.id}`)
        expect(await screen.findByRole('heading', { level: 1, name: new RegExp(chapter.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })).toBeInTheDocument()
        expect(screen.getByRole('heading', { level: 2, name: 'Quiz' })).toBeInTheDocument()
        unmount()
      }
    }
  }, 60000)
})
