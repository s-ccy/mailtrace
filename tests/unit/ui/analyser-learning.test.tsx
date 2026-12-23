import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AppProviders, AppRoutes } from '../../../src/app/App'
import { getChapter } from '../../../src/content/learning-paths'
import { TERM_LESSONS, TermText, lessonHref } from '../../../src/features/analyser/terms'
import { createInlineAnalysisService } from '../../../src/services/analysisService'

beforeAll(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
})

afterAll(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
})

describe('analyser learning links', () => {
  it('opens the header guide from the paste input and preserves the draft on return', async () => {
    render(
      <AppProviders service={createInlineAnalysisService()}>
        <MemoryRouter initialEntries={['/analyser?mode=paste']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    )
    const textarea = await screen.findByLabelText<HTMLTextAreaElement>(/Raw email headers/)
    fireEvent.change(textarea, { target: { value: 'From: sender@example.net' } })
    fireEvent.click(screen.getByRole('link', { name: 'Find and copy headers for your email app' }))
    const heading = await screen.findByRole('heading', { name: 'Find and copy email headers', level: 2 })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByRole('heading', { name: 'Gmail and Google Workspace (web)' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Classic Outlook for Windows' })).toBeVisible()
    fireEvent.click(screen.getByRole('link', { name: 'Phishing Analyser’s Paste headers option' }))
    expect(await screen.findByLabelText<HTMLTextAreaElement>(/Raw email headers/)).toHaveValue('From: sender@example.net')
  })

  it('maps every term to an existing Path B or C section', () => {
    const terms = new Set<string>()
    for (const lesson of TERM_LESSONS) {
      const chapter = getChapter(lesson.path, lesson.chapter)
      expect(chapter, lessonHref(lesson)).toBeDefined()
      expect(chapter?.sections.find(section => section.id === lesson.section), lessonHref(lesson)).toBeDefined()
      for (const term of lesson.terms) {
        expect(terms.has(term.toLowerCase()), term).toBe(false)
        terms.add(term.toLowerCase())
      }
    }
  })

  it('links known terms without making addresses or URLs into links', () => {
    render(
      <MemoryRouter>
        <TermText text="SPF and DKIM signatures. Do not follow https://spf.example or mail dkim@example.com." />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'SPF' })).toHaveAttribute('href', '/learn/soc/soc-ch09#section-what-spf-authenticates')
    expect(screen.getByRole('link', { name: 'DKIM signatures' })).toHaveAttribute('href', '/learn/soc/soc-ch10#section-signature-anatomy')
    expect(screen.getAllByRole('link')).toHaveLength(2)
    expect(screen.getByText(/Do not follow/)).toHaveTextContent('https://spf.example or mail dkim@example.com.')
  })

  it('retains the paste draft and result tab while following a lesson link and returning', async () => {
    render(
      <AppProviders service={createInlineAnalysisService()}>
        <MemoryRouter initialEntries={['/analyser?mode=paste']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    )
    const textarea = await screen.findByLabelText<HTMLTextAreaElement>(/Raw email headers/)
    const draft = 'Received: from mail.example.net by mx.example.org; Tue, 8 Sep 2026 10:02:00 +0000\nFrom: sender@example.net'
    fireEvent.change(textarea, { target: { value: draft } })
    fireEvent.click(screen.getByRole('link', { name: 'Learning Centre' }))
    await screen.findByRole('heading', { name: 'Learning Centre', level: 1 }, { timeout: 10000 })
    fireEvent.click(screen.getByRole('link', { name: 'Phishing Analyser' }))
    expect(await screen.findByLabelText<HTMLTextAreaElement>(/Raw email headers/)).toHaveValue(draft)

    fireEvent.click(screen.getByRole('button', { name: 'Analyse' }))
    const tabs = await screen.findByRole('tablist', { name: 'Analysis sections' }, { timeout: 10000 })
    fireEvent.click(within(tabs).getByRole('tab', { name: 'Authentication' }))
    const panel = await screen.findByRole('tabpanel')
    const spf = await within(panel).findAllByRole('link', { name: 'SPF' })
    fireEvent.click(spf[0])
    const target = await screen.findByRole('heading', { name: 'What SPF authenticates – and what it does not', level: 2 })
    await waitFor(() => expect(target).toHaveFocus())
    fireEvent.click(screen.getByRole('link', { name: 'Phishing Analyser' }))
    const returnedTabs = await screen.findByRole('tablist', { name: 'Analysis sections' })
    expect(within(returnedTabs).getByRole('tab', { name: 'Authentication' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Analysis complete')).toBeInTheDocument()

    fireEvent.click(within(returnedTabs).getByRole('tab', { name: /Header Inspector/ }))
    const filter = await screen.findByLabelText('Filter headers')
    fireEvent.change(filter, { target: { value: 'Received' } })
    fireEvent.click(screen.getByRole('button', { name: /^Received/ }))
    fireEvent.click(screen.getByRole('link', { name: 'Received' }))
    const receivedTarget = await screen.findByRole('heading', { name: 'The structure of a Received field', level: 2 })
    await waitFor(() => expect(receivedTarget).toHaveFocus())
    fireEvent.click(screen.getByRole('link', { name: 'Phishing Analyser' }))
    expect(await screen.findByLabelText('Filter headers')).toHaveValue('Received')
    expect(screen.getByText('Analysis complete')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reset analysis' }))
    expect(await screen.findByLabelText<HTMLTextAreaElement>(/Raw email headers/)).toHaveValue('')
  }, 20000)

  it('opens advanced details when linked directly to an advanced section', async () => {
    render(
      <AppProviders service={createInlineAnalysisService()}>
        <MemoryRouter initialEntries={['/learn/soc/soc-ch11#section-tree-walk']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    )
    const target = await screen.findByRole('heading', { name: /Organizational Domains and the DNS Tree Walk/, level: 2 })
    await waitFor(() => expect(target).toHaveFocus())
    expect(screen.getByRole('button', { name: /Show advanced detail/i })).toHaveAttribute('aria-expanded', 'true')
  })
})
