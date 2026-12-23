import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AppProviders, AppRoutes } from '../../../src/app/App'
import { GLOSSARY, getGlossaryEntry } from '../../../src/content/glossary'
import { ALL_CHAPTERS } from '../../../src/content/learning-paths'

function renderAt(path: string) {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProviders>,
  )
}

beforeAll(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
})

afterAll(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
})

describe('Learning Centre', () => {
  it('searches lessons and glossary terms and opens the glossary result', async () => {
    renderAt('/learn')
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search term' }), { target: { value: 'dmarc' } })
    const result = await screen.findByRole('link', { name: 'DMARC' })
    fireEvent.click(result)
    const heading = await screen.findByRole('heading', { name: 'DMARC', level: 3 })
    expect(within(heading.closest('article')!).getByText(/domain-based policy/i)).toBeInTheDocument()
  })

  it('filters glossary entries and reports when no terms match', async () => {
    renderAt('/learn/glossary')
    const search = await screen.findByRole('searchbox', { name: 'Search the glossary' })
    fireEvent.change(search, { target: { value: 'ARC' } })
    expect(screen.getByRole('heading', { name: 'Authenticated Received Chain', level: 3 })).toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'no-such-term-123' } })
    expect(screen.getByText(/No terms match/)).toBeInTheDocument()
  })

  it('opens the Everyday path, reveals an exercise solution and checks a quiz answer', async () => {
    renderAt('/learn/everyday')
    fireEvent.click(await screen.findByRole('link', { name: '1. Understanding Email' }))
    expect(await screen.findByRole('heading', { name: '1. Understanding Email', level: 1 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reveal solution' }))
    expect(screen.getByText('The sender domain is example.org; the reply domain is example.net.')).toBeVisible()
    fireEvent.click(screen.getByRole('radio', { name: 'The domain.' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Check answer' })[0])
    expect(screen.getByText('The domain is the part after the @ sign.')).toBeVisible()
    fireEvent.click(screen.getByRole('link', { name: /2\. Recognising Phishing/ }))
    expect(await screen.findByRole('heading', { name: '2. Recognising Phishing', level: 1 })).toBeInTheDocument()
  })

  it('links to newly available chapter samples', async () => {
    renderAt('/learn/soc/soc-ch09')
    expect(await screen.findByRole('link', { name: /Analyse the payroll phishing sample/i })).toHaveAttribute('href', expect.stringContaining('sample=payroll-phish'))
    expect(screen.getByRole('link', { name: /SPF after forwarding/i })).toHaveAttribute('href', expect.stringContaining('sample=forwarded-spf'))
  })

  it('links chapter summaries, headings, quiz options and historical references to their RFCs', async () => {
    const { container } = renderAt('/learn/soc/soc-ch11')
    await screen.findByRole('heading', { name: /DMARC/i, level: 1 }, { timeout: 10000 })
    const links = screen.getAllByRole('link', { name: 'RFC 9989 (opens in a new tab)' })
    expect(links.length).toBeGreaterThan(2)
    for (const link of links) {
      expect(link).toHaveAttribute('href', 'https://www.rfc-editor.org/rfc/rfc9989.html')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    expect(screen.getAllByRole('link', { name: 'RFC 7489 (opens in a new tab)' }).length).toBeGreaterThan(0)
    expect(container.querySelector('a a')).toBeNull()
  })

  it('resolves glossary links from the published chapters', () => {
    expect(new Set(GLOSSARY.map(entry => entry.id)).size).toBe(GLOSSARY.length)
    for (const chapter of ALL_CHAPTERS) {
      for (const term of chapter.keyTerms) {
        if (term.glossaryId) expect(getGlossaryEntry(term.glossaryId), `${chapter.id}: ${term.glossaryId}`).toBeDefined()
      }
    }
    for (const entry of GLOSSARY) {
      for (const id of entry.related) expect(getGlossaryEntry(id), `${entry.id}: ${id}`).toBeDefined()
    }
  })
})
