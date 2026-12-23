import { useId, useState } from 'react'
import { CircleCheck, CircleX, Eye, RotateCcw } from 'lucide-react'
import type { QuizQuestion as QuizQuestionData } from '../content/types'
import { RichText } from './RichText'
import { RfcText } from './RfcText'

export interface QuestionOutcome {
  questionId: string
  /** True only when the learner chose the correct option themselves. */
  correct: boolean
  /** True when the learner chose to reveal the answer instead of answering. */
  revealed: boolean
}

interface QuestionProps {
  question: QuizQuestionData
  number?: number
  allowReveal?: boolean
  onOutcome?: (outcome: QuestionOutcome) => void
  headingLevel?: 3 | 4
}

/** A multiple-choice question: explanations for every option appear after checking or revealing. */
export function QuizQuestionCard({ question, number, allowReveal = false, onOutcome }: QuestionProps) {
  const name = useId()
  const [selected, setSelected] = useState<string | null>(null)
  const [checked, setChecked] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [message, setMessage] = useState('')
  const correctOption = question.options.find(option => option.correct)
  const answered = checked || revealed

  const check = () => {
    if (!selected) {
      setMessage('Select an answer first.')
      return
    }
    const correct = selected === correctOption?.id
    setChecked(true)
    setMessage(correct ? 'Correct.' : `Not quite. The correct answer is: ${correctOption?.text ?? ''}`)
    onOutcome?.({ questionId: question.id, correct, revealed: false })
  }

  const reveal = () => {
    setRevealed(true)
    setMessage(`Answer revealed: ${correctOption?.text ?? ''}`)
    onOutcome?.({ questionId: question.id, correct: false, revealed: true })
  }

  const retry = () => {
    setChecked(false)
    setRevealed(false)
    setSelected(null)
    setMessage('')
  }

  return (
    <div className="quiz-question">
      <fieldset>
        <legend>
          {number !== undefined && <span className="muted">Question {number}. </span>}
          <RichText text={question.question} />
        </legend>
        {question.options.map(option => {
          const isSelected = selected === option.id
          const result = answered ? (option.correct ? 'correct' : isSelected ? 'incorrect' : undefined) : undefined
          return (
            <label key={option.id} className="quiz-option" data-result={result}>
              <input
                type="radio"
                name={name}
                value={option.id}
                checked={isSelected}
                disabled={answered}
                onChange={() => {
                  setSelected(option.id)
                  setMessage('')
                }}
              />
              <span>
                <RichText text={option.text} />
                {answered && (
                  <span className="quiz-option__explanation">
                    {option.correct ? (
                      <strong className="cluster" style={{ display: 'inline-flex', color: 'var(--success)' }}>
                        <CircleCheck size={14} aria-hidden="true" /> Correct answer.
                      </strong>
                    ) : isSelected ? (
                      <strong className="cluster" style={{ display: 'inline-flex', color: 'var(--danger)' }}>
                        <CircleX size={14} aria-hidden="true" /> Your answer — incorrect.
                      </strong>
                    ) : (
                      <strong>Incorrect.</strong>
                    )}{' '}
                    <RichText text={option.explanation} />
                  </span>
                )}
              </span>
            </label>
          )
        })}
      </fieldset>
      <div className="cluster" style={{ marginTop: 'var(--space-2)' }}>
        {!answered && (
          <button type="button" className="button button--primary button--small" onClick={check}>
            Check answer
          </button>
        )}
        {!answered && allowReveal && (
          <button type="button" className="button button--ghost button--small" onClick={reveal}>
            <Eye size={14} aria-hidden="true" /> Reveal answer
          </button>
        )}
        {answered && (
          <button type="button" className="button button--secondary button--small" onClick={retry}>
            <RotateCcw size={14} aria-hidden="true" /> Try again
          </button>
        )}
        <span role="status" aria-live="polite" className="small">
          <RfcText text={message} />
        </span>
      </div>
    </div>
  )
}

interface QuizProps {
  questions: QuizQuestionData[]
  allowReveal?: boolean
  onOutcome?: (outcome: QuestionOutcome) => void
}

export function Quiz({ questions, allowReveal, onOutcome }: QuizProps) {
  const [outcomes, setOutcomes] = useState<Record<string, QuestionOutcome>>({})
  const answered = Object.values(outcomes)
  const correct = answered.filter(outcome => outcome.correct).length
  return (
    <div className="stack">
      {questions.map((question, index) => (
        <QuizQuestionCard
          key={question.id}
          question={question}
          number={index + 1}
          allowReveal={allowReveal}
          onOutcome={outcome => {
            setOutcomes(current => ({ ...current, [outcome.questionId]: outcome }))
            onOutcome?.(outcome)
          }}
        />
      ))}
      <p className="small muted" aria-live="polite">
        {answered.length === 0
          ? `${questions.length} questions. Choose an answer and select “Check answer” to see explanations.`
          : `Answered ${answered.length} of ${questions.length}; ${correct} correct on the latest attempt.`}
      </p>
    </div>
  )
}
