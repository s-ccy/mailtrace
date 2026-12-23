import { describe, expect, it } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AppProviders, AppRoutes } from '../../../src/app/App'
import { createInlineAnalysisService } from '../../../src/services/analysisService'

const HEADERS = [
  'Received: from mail.example.net (mail.example.net [192.0.2.10]) by mx.example.org with ESMTPS id abc123; Mon, 6 Jan 2025 10:00:05 +0000',
  'Authentication-Results: mx.example.org; spf=fail smtp.mailfrom=example.net; dkim=none; dmarc=fail header.from=example.com',
  'From: "Example Bank" <security@example.com>',
  'Reply-To: <collector@example.net>',
  'To: <user@example.org>',
  'Subject: Verify your account',
  'Date: Mon, 6 Jan 2025 10:00:00 +0000',
  'Message-ID: <abc123@example.net>',
  '',
  'Please verify at https://login.example.net/verify',
].join('\r\n')

describe('Phishing Analyser paste flow', () => {
  it('analyses pasted headers and shows the result tabs', async () => {
    render(
      <AppProviders service={createInlineAnalysisService()}>
        <MemoryRouter initialEntries={['/analyser?mode=paste']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    )
    const textarea = await screen.findByLabelText(/Raw email headers/)
    fireEvent.change(textarea, { target: { value: HEADERS } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyse' }))

    const tablist = await screen.findByRole('tablist', { name: 'Analysis sections' }, { timeout: 10000 })
    const findingsTab = within(tablist).getByRole('tab', { name: /Findings/ })
    expect(within(tablist).getByRole('tab', { name: /Overview/ })).toHaveAttribute('aria-selected', 'true')

    fireEvent.click(findingsTab)
    await waitFor(() => expect(within(tablist).getByRole('tab', { name: /Findings/ })).toHaveAttribute('aria-selected', 'true'))
    const panel = await screen.findByRole('tabpanel')
    await waitFor(() => expect(panel.textContent).toMatch(/Rule ID|rule/i), { timeout: 10000 })
    expect(document.querySelector('a[href*="login.example.net"]')).toBeNull()
  })

  it('rejects empty input with a message', async () => {
    render(
      <AppProviders service={createInlineAnalysisService()}>
        <MemoryRouter initialEntries={['/analyser?mode=paste']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('loads the legacy invoice link into the analyser', async () => {
    render(
      <AppProviders service={createInlineAnalysisService()}>
        <MemoryRouter initialEntries={['/analyser?sample=invoice']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    )
    expect(await screen.findByRole('tablist', { name: 'Analysis sections' }, { timeout: 10000 })).toBeInTheDocument()
    expect(screen.queryByText(/sample.*does not exist/i)).not.toBeInTheDocument()
    expect(screen.getAllByText(/Example invoice notification/i).length).toBeGreaterThan(0)
  })

  it('links RFC explanations while keeping message evidence non-clickable', async () => {
    render(
      <AppProviders service={createInlineAnalysisService()}>
        <MemoryRouter initialEntries={['/analyser?mode=paste']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    )
    const textarea = await screen.findByLabelText(/Raw email headers/, {}, { timeout: 10000 })
    fireEvent.change(textarea, { target: { value: HEADERS.replace('Subject: Verify your account', 'Subject: RFC 9989 evidence') } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyse' }))
    const tablist = await screen.findByRole('tablist', { name: 'Analysis sections' }, { timeout: 10000 })
    const standard = screen.getAllByRole('link', { name: 'RFC 9989 (opens in a new tab)' })[0]
    expect(standard).toHaveAttribute('href', 'https://www.rfc-editor.org/rfc/rfc9989.html')
    expect(standard).toHaveAttribute('target', '_blank')
    fireEvent.click(within(tablist).getByRole('tab', { name: /Raw/ }))
    const raw = await screen.findByLabelText('raw headers', { selector: 'pre' })
    expect(raw).toHaveTextContent('Subject: RFC 9989 evidence')
    expect(within(raw).queryByRole('link')).not.toBeInTheDocument()
  })

  it('filters the sample library and analyses a newly added example', async () => {
    render(
      <AppProviders service={createInlineAnalysisService()}>
        <MemoryRouter initialEntries={['/analyser/samples']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    )
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search samples' }), { target: { value: 'numeric address' } })
    expect(screen.getByText('1 of 24 samples')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Learning notes'))
    expect(screen.getByText(/reserved documentation address/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /Analyse\s*Link to a numeric address/ }))
    expect(await screen.findByRole('tablist', { name: 'Analysis sections' }, { timeout: 10000 })).toBeInTheDocument()
    expect(screen.getByText(/Link to a numeric address \(fictional sample\)/)).toBeInTheDocument()
    expect(screen.getByText('Analysis complete')).toBeInTheDocument()
  })

  it('loads the example into the paste input', async () => {
    render(
      <AppProviders service={createInlineAnalysisService()}>
        <MemoryRouter initialEntries={['/analyser?mode=paste']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /Load example/i }))
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Raw email headers/).value).toContain('Reply-To: support@example.net')
  })
})
