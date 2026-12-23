import { describe, expect, it } from 'vitest'
import type { Chapter, ContentBlock } from '../../../src/content/types'
import { SAMPLE_IDS } from '../../../src/content/types'
import { ANALYSER_SECTIONS } from '../../../src/core/analysis/types'
import ch09 from '../../../src/content/learning-paths/soc/ch09'
import ch10 from '../../../src/content/learning-paths/soc/ch10'
import ch11 from '../../../src/content/learning-paths/soc/ch11'
import ch12 from '../../../src/content/learning-paths/soc/ch12'
import ch13 from '../../../src/content/learning-paths/soc/ch13'
import ch14 from '../../../src/content/learning-paths/soc/ch14'
import ch15 from '../../../src/content/learning-paths/soc/ch15'

const chapters: [number, Chapter][] = [
  [9, ch09], [10, ch10], [11, ch11], [12, ch12], [13, ch13], [14, ch14], [15, ch15],
]

const blocksOf = (chapter: Chapter): ContentBlock[] => chapter.sections.flatMap(section => section.blocks)

describe.each(chapters)('soc chapter %i', (number, chapter) => {
  it('has a consistent id, number and path', () => {
    expect(chapter.pathId).toBe('soc')
    expect(chapter.number).toBe(number)
    expect(chapter.id).toBe(`soc-ch${String(number).padStart(2, '0')}`)
  })

  it('contains the required structural parts', () => {
    const blocks = blocksOf(chapter)
    expect(chapter.introduction.length).toBeGreaterThan(0)
    expect(chapter.objectives.length).toBeGreaterThan(0)
    expect(chapter.prerequisites.length).toBeGreaterThan(0)
    expect(blocks.some(block => block.type === 'diagram')).toBe(true)
    expect(blocks.some(block => block.type === 'example')).toBe(true)
    expect(chapter.sections.some(section => section.level === 'advanced')).toBe(true)
    expect(chapter.misconceptions.length).toBeGreaterThanOrEqual(3)
    for (const item of chapter.misconceptions) expect(item.correction.trim()).not.toBe('')
    expect(chapter.exercise.tasks.length).toBeGreaterThan(0)
    expect(chapter.exercise.solution.length).toBeGreaterThan(0)
    expect(chapter.summaryPoints.length).toBeGreaterThan(0)
  })

  it('has unique section ids', () => {
    const ids = chapter.sections.map(section => section.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has at least six well-formed quiz questions', () => {
    expect(chapter.quiz.length).toBeGreaterThanOrEqual(6)
    const ids = chapter.quiz.map(question => question.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const question of chapter.quiz) {
      expect(question.options.length).toBeGreaterThanOrEqual(3)
      expect(question.options.length).toBeLessThanOrEqual(4)
      expect(question.options.filter(option => option.correct)).toHaveLength(1)
      for (const option of question.options) expect(option.explanation.trim()).not.toBe('')
    }
  })

  it('cites 2–6 https references', () => {
    expect(chapter.references.length).toBeGreaterThanOrEqual(2)
    expect(chapter.references.length).toBeLessThanOrEqual(6)
    for (const reference of chapter.references) expect(reference.url).toMatch(/^https:\/\//)
  })

  it('links to the analyser with valid sections and samples', () => {
    expect(chapter.analyserLinks.length).toBeGreaterThanOrEqual(1)
    expect(chapter.analyserLinks.length).toBeLessThanOrEqual(3)
    const links = [...chapter.analyserLinks, ...(chapter.exercise.analyserLink ? [chapter.exercise.analyserLink] : [])]
    for (const link of links) {
      expect(ANALYSER_SECTIONS).toContain(link.section)
      if (link.sampleId) expect(SAMPLE_IDS).toContain(link.sampleId)
    }
  })

  it('uses only kebab-case glossary ids', () => {
    for (const term of chapter.keyTerms) {
      if (term.glossaryId) expect(term.glossaryId).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    }
  })

  it('does not present RFC 7489 as the current DMARC specification', () => {
    expect(JSON.stringify(chapter)).not.toMatch(/\bpct=/)
    for (const reference of chapter.references) {
      if (reference.url.includes('rfc7489')) expect(reference.title.toLowerCase()).toMatch(/histor|obsolete/)
    }
  })

  it('does not use inline HTML in prose', () => {
    for (const block of blocksOf(chapter)) {
      if (block.type === 'paragraph' || block.type === 'callout') expect(block.text).not.toMatch(/<\/?[a-z][a-z0-9]*[\s>]/i)
    }
  })

  it('uses only reserved example domains in code samples', () => {
    for (const block of blocksOf(chapter)) {
      const code = block.type === 'code' || block.type === 'example' ? block.code ?? '' : ''
      const domains = code.replace(/[\w.+=-]+@/g, '@').match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi) ?? []
      const hostnames = domains
        .map(domain => domain.toLowerCase())
        .filter(domain => !/^(smtp|header|policy|body)\./.test(domain))
        .filter(domain => !/\.(pdf|html?|zip|docx?|xlsx?|eml|msg|ics|svg|iso|lnk|txt|js|exe)$/.test(domain))
      for (const domain of hostnames) expect(domain).toMatch(/\.(example|test|invalid)$|(^|\.)example\.(com|net|org)$/)
    }
  })
})
