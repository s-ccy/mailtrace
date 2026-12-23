import { describe, expect, it } from 'vitest'
import { getPath } from '../../../src/content/learning-paths'
import { getSample } from '../../../src/content/sample-emails'
import { getGlossaryEntry } from '../../../src/content/glossary'
import { ANALYSER_SECTIONS } from '../../../src/core/analysis/types'

describe('Everyday Email Security', () => {
  const chapters = getPath('everyday')!.chapters

  it('publishes the eight lessons in order', () => {
    expect(chapters.map(chapter => chapter.title)).toEqual([
      'Understanding Email',
      'Recognising Phishing',
      'Social Engineering',
      'Safe Links and Attachments',
      'Protecting Your Email Account',
      'Safe Email Habits',
      'What to Do When You Receive a Suspicious Email',
      'What to Do If You Have Been Phished',
    ])
    chapters.forEach((chapter, index) => {
      expect(chapter.id).toBe(`everyday-ch${String(index + 1).padStart(2, '0')}`)
      expect(chapter.number).toBe(index + 1)
      expect(chapter.pathId).toBe('everyday')
      expect(chapter.difficulty).toBe('beginner')
    })
  })

  it('provides complete offline lessons with usable exercises and knowledge checks', () => {
    const questionIds = new Set<string>()
    for (const chapter of chapters) {
      const blocks = chapter.sections.flatMap(section => section.blocks)
      expect(chapter.introduction.length, chapter.id).toBeGreaterThanOrEqual(2)
      expect(chapter.objectives.length, chapter.id).toBeGreaterThanOrEqual(3)
      expect(chapter.sections.filter(section => section.level === 'core').length, chapter.id).toBeGreaterThanOrEqual(3)
      expect(chapter.sections.some(section => section.level === 'advanced'), chapter.id).toBe(true)
      expect(blocks.some(block => block.type === 'example'), chapter.id).toBe(true)
      expect(blocks.some(block => block.type === 'diagram' && block.steps.length >= 3), chapter.id).toBe(true)
      expect(chapter.keyTerms.length, chapter.id).toBeGreaterThanOrEqual(5)
      expect(chapter.misconceptions.length, chapter.id).toBeGreaterThanOrEqual(3)
      expect(chapter.exercise.tasks.length, chapter.id).toBeGreaterThanOrEqual(2)
      expect(chapter.exercise.solution.length, chapter.id).toBeGreaterThanOrEqual(2)
      expect(chapter.summaryPoints.length, chapter.id).toBeGreaterThanOrEqual(3)
      expect(chapter.references.length, chapter.id).toBeGreaterThanOrEqual(2)
      expect(chapter.quiz.length, chapter.id).toBeGreaterThanOrEqual(3)
      for (const question of chapter.quiz) {
        expect(questionIds.has(question.id), question.id).toBe(false)
        questionIds.add(question.id)
        expect(question.options.length, question.id).toBeGreaterThanOrEqual(3)
        expect(question.options.filter(option => option.correct), question.id).toHaveLength(1)
        expect(new Set(question.options.map(option => option.id)).size, question.id).toBe(question.options.length)
        for (const option of question.options) expect(option.explanation.trim().length, question.id).toBeGreaterThan(10)
      }
    }
  })

  it('links only to available samples, valid analyser sections and existing glossary entries', () => {
    for (const chapter of chapters) {
      expect(chapter.analyserLinks.length, chapter.id).toBeGreaterThan(0)
      const links = [...chapter.analyserLinks, ...(chapter.exercise.analyserLink ? [chapter.exercise.analyserLink] : [])]
      for (const link of links) {
        expect(ANALYSER_SECTIONS, chapter.id).toContain(link.section)
        if (link.sampleId) expect(getSample(link.sampleId), `${chapter.id}: ${link.sampleId}`).toBeDefined()
      }
      for (const term of chapter.keyTerms) {
        if (term.glossaryId) expect(getGlossaryEntry(term.glossaryId), `${chapter.id}: ${term.glossaryId}`).toBeDefined()
      }
      for (const reference of chapter.references) expect(reference.url, chapter.id).toMatch(/^https:\/\//)
    }
  })
})
