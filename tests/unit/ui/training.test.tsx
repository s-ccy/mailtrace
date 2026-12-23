import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AppProviders, AppRoutes } from '../../../src/app/App'
import { createInlineAnalysisService } from '../../../src/services/analysisService'
import { CASE_STUDIES } from '../../../src/content/case-studies'
import { GUIDED_SAMPLE_ID, GUIDED_STEPS } from '../../../src/content/guided'
import { LAB_SCENARIOS } from '../../../src/content/laboratory'
import { getSample } from '../../../src/content/sample-emails'

function renderAt(path: string) {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  return render(
    <AppProviders service={createInlineAnalysisService()}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProviders>,
  )
}

afterEach(() => vi.restoreAllMocks())

describe('SOC training', () => {
  it('uses available samples and answerable questions throughout training', () => {
    expect(getSample(GUIDED_SAMPLE_ID)).toBeDefined()
    expect(GUIDED_STEPS).toHaveLength(10)
    for (const step of GUIDED_STEPS) {
      expect(step.question.options.filter(option => option.correct)).toHaveLength(1)
      expect(step.question.options.every(option => option.explanation.trim())).toBe(true)
    }
    for (const lab of LAB_SCENARIOS) {
      expect(getSample(lab.sampleId), lab.id).toBeDefined()
      for (const question of lab.questions) {
        expect(question.options.filter(option => option.correct)).toHaveLength(1)
        expect(question.options.every(option => option.explanation.trim())).toBe(true)
      }
    }
    for (const study of CASE_STUDIES) {
      for (const evidence of study.evidence) {
        if (evidence.sampleId) expect(getSample(evidence.sampleId), study.id).toBeDefined()
      }
    }
  })

  it('opens the laboratory and analyses its sample', async () => {
    renderAt('/training')
    fireEvent.click(await screen.findByRole('link', { name: /Phishing laboratory/i }))
    fireEvent.click(await screen.findByRole('link', { name: /Invoice reply destination/i }))
    expect(await screen.findByRole('heading', { name: 'Invoice reply destination', level: 1 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Load sample in analyser' }))
    expect(await screen.findByRole('tablist', { name: 'Analysis sections' }, { timeout: 10000 })).toBeInTheDocument()
    expect(screen.getAllByText(/Example invoice notification/).length).toBeGreaterThan(0)
  })

  it('opens a case and reveals its findings', async () => {
    renderAt('/training/cases')
    fireEvent.click(await screen.findByRole('link', { name: /Unexpected invoice reply address/i }))
    expect(await screen.findByRole('heading', { name: 'Unexpected invoice reply address', level: 1 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reveal the outcome' }))
    expect(screen.getByText('The message reports DMARC fail.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Analyse Invoice with a different Reply-To/ })).toHaveAttribute('href', '/analyser?sample=reply-to-mismatch')
  })

  it('does not count visiting steps or wrong answers, but tracks revealed answers and revisiting', async () => {
    renderAt('/training/guided')
    const progress = await screen.findByRole('progressbar', { name: 'Guided investigation progress' })
    expect(progress).toHaveAttribute('aria-valuenow', '0')

    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    expect(progress).toHaveAttribute('aria-valuenow', '0')
    fireEvent.click(screen.getByRole('radio', { name: 'Message-ID' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(progress).toHaveAttribute('aria-valuenow', '0')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reveal answer' }))
    expect(progress).toHaveAttribute('aria-valuenow', '10')

    const steps = screen.getByRole('navigation', { name: 'Investigation steps' })
    for (const step of GUIDED_STEPS.filter(item => item.number !== 2)) {
      fireEvent.click(within(steps).getByRole('button', { name: new RegExp(step.title) }))
      fireEvent.click(screen.getByRole('button', { name: 'Reveal answer' }))
    }
    expect(progress).toHaveAttribute('aria-valuenow', '100')
    expect(screen.getByText('Investigation complete')).toBeInTheDocument()
    fireEvent.click(within(steps).getByRole('button', { name: /Inspect the headers/ }))
    expect(progress).toHaveAttribute('aria-valuenow', '100')
  })
})
