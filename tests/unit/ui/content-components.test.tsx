import { describe, expect, it } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { RichText, tokenizeRichText } from '../../../src/components/RichText'
import { QuizQuestionCard } from '../../../src/components/Quiz'
import type { QuizQuestion } from '../../../src/content/types'

describe('RichText', () => {
  it('renders safe inline markup as elements', () => {
    const { container } = render(<RichText text="Use `dig` to **check** *records* via [RFC 7489](https://www.rfc-editor.org/rfc/rfc7489)." />)
    expect(container.querySelector('code')?.textContent).toBe('dig')
    expect(container.querySelector('strong')?.textContent).toBe('check')
    expect(container.querySelector('em')?.textContent).toBe('records')
    const link = screen.getByRole('link', { name: /RFC 7489/ })
    expect(link).toHaveAttribute('href', 'https://www.rfc-editor.org/rfc/rfc7489')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('never creates links for javascript:, data: or http: URLs', () => {
    const { container } = render(<RichText text="[click](javascript:alert(1)) [data](data:text/html,x) [plain](http://example.com)" />)
    expect(container.querySelectorAll('a')).toHaveLength(0)
    expect(container.textContent).toContain('click')
  })

  it('renders HTML as literal text', () => {
    const { container } = render(<RichText text={'<img src=x onerror="alert(1)"><b>bold</b>'} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('b')).toBeNull()
    expect(container.textContent).toContain('<img src=x')
  })

  it('tokenises plain text without markup into a single text token', () => {
    expect(tokenizeRichText('plain text')).toHaveLength(1)
  })
})

const QUESTION: QuizQuestion = {
  id: 'q1',
  question: 'Which header shows the visible sender?',
  options: [
    { id: 'a', text: 'From', correct: true, explanation: 'From is what the mail client displays.' },
    { id: 'b', text: 'Return-Path', correct: false, explanation: 'Return-Path is the bounce address.' },
  ],
}

describe('Quiz', () => {
  it('shows explanations for every option only after answering', () => {
    render(<QuizQuestionCard question={QUESTION} />)
    expect(screen.queryByText(/bounce address/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Return-Path' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText(/bounce address/)).toBeInTheDocument()
    expect(screen.getByText(/mail client displays/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/Not quite/)
  })

  it('asks for a selection before checking', () => {
    render(<QuizQuestionCard question={QUESTION} />)
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByRole('status')).toHaveTextContent('Select an answer first.')
  })
})
