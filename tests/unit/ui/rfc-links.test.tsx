import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ContentBlocks } from '../../../src/components/ContentBlocks'
import { ReferenceLink } from '../../../src/components/ExternalLink'
import { RichText } from '../../../src/components/RichText'
import { TermText } from '../../../src/features/analyser/terms'

function expectRfcLink(number: string, link: HTMLElement) {
  expect(link).toHaveAttribute('href', `https://www.rfc-editor.org/rfc/rfc${number}.html`)
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
}

describe('RFC links', () => {
  it('links plain, formatted, compact and slash-separated references without changing URLs', () => {
    const text = 'RFC 5322, **RFC 7208**, `RFC5321.From`, RFC 2369/8058 and https://www.rfc-editor.org/rfc/rfc1918.html'
    const { container } = render(<RichText text={text} />)
    for (const number of ['5322', '7208', '5321', '2369', '8058']) {
      expectRfcLink(number, screen.getByRole('link', { name: `RFC ${number} (opens in a new tab)` }))
    }
    expect(container.textContent).toBe('RFC 5322, RFC 7208, RFC5321.From, RFC 2369/8058 and https://www.rfc-editor.org/rfc/rfc1918.html')
    expect(screen.queryByRole('link', { name: /RFC 1918/ })).not.toBeInTheDocument()
  })

  it('preserves existing external links without nesting links', () => {
    const { container } = render(<RichText text="[RFC 1918](https://www.rfc-editor.org/rfc/rfc1918.html)" />)
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(container.querySelector('a a')).toBeNull()
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://www.rfc-editor.org/rfc/rfc1918.html')
  })

  it('links each RFC in a multi-standard reference to its own standard', () => {
    render(<ReferenceLink href="https://www.rfc-editor.org/rfc/rfc7489.html" title="RFC 7489 (obsoleted by RFC 9989)" />)
    for (const number of ['7489', '9989']) {
      expectRfcLink(number, screen.getByRole('link', { name: `RFC ${number} (opens in a new tab)` }))
    }
  })

  it('links standards alongside analyser lesson links', () => {
    const { container } = render(<MemoryRouter><TermText text="DMARC follows RFC 9989 and supersedes RFC 7489." /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'DMARC' })).toHaveAttribute('href', '/learn/soc/soc-ch11#section-why-dmarc')
    for (const number of ['9989', '7489']) {
      expectRfcLink(number, screen.getByRole('link', { name: `RFC ${number} (opens in a new tab)` }))
    }
    expect(container.querySelector('a a')).toBeNull()
  })

  it('links standards in lesson tables, captions and code examples', () => {
    const { container } = render(<ContentBlocks blocks={[
      { type: 'table', caption: 'RFC 7208 results', headers: ['Standard'], rows: [['RFC 9989']] },
      { type: 'example', title: 'Example', text: 'Example text', code: '; RFC 5321\nDATA' },
    ]} />)
    for (const number of ['7208', '9989', '5321']) {
      expectRfcLink(number, screen.getByRole('link', { name: `RFC ${number} (opens in a new tab)` }))
    }
    expect(within(container.querySelector('pre')!).getByRole('link')).toHaveTextContent('RFC 5321')
  })
})
