import { describe, expect, it } from 'vitest'
import type { Chapter } from '../../../src/content/types'
import { SAMPLE_IDS } from '../../../src/content/types'
import { ANALYSER_SECTIONS } from '../../../src/core/analysis/types'
import ch01 from '../../../src/content/learning-paths/soc/ch01'
import ch02 from '../../../src/content/learning-paths/soc/ch02'
import ch03 from '../../../src/content/learning-paths/soc/ch03'
import ch04 from '../../../src/content/learning-paths/soc/ch04'
import ch05 from '../../../src/content/learning-paths/soc/ch05'
import ch06 from '../../../src/content/learning-paths/soc/ch06'
import ch07 from '../../../src/content/learning-paths/soc/ch07'
import ch08 from '../../../src/content/learning-paths/soc/ch08'

const chapters: Chapter[] = [ch01, ch02, ch03, ch04, ch05, ch06, ch07, ch08]
const sampleIds: readonly string[] = SAMPLE_IDS
const sections: readonly string[] = ANALYSER_SECTIONS

function blocksOf(chapter: Chapter) {
  return chapter.sections.flatMap(section => section.blocks)
}

function allLinks(chapter: Chapter) {
  return chapter.exercise.analyserLink ? [...chapter.analyserLinks, chapter.exercise.analyserLink] : chapter.analyserLinks
}

describe.each(chapters.map((chapter, index) => [chapter.id, chapter, index + 1] as const))('%s', (_id, chapter, number) => {
  it('has the expected identity', () => {
    expect(chapter.pathId).toBe('soc')
    expect(chapter.number).toBe(number)
    expect(chapter.id).toBe(`soc-ch${String(number).padStart(2, '0')}`)
  })

  it('contains the required structural elements', () => {
    expect(chapter.introduction.length).toBeGreaterThan(0)
    expect(chapter.objectives.length).toBeGreaterThan(0)
    expect(chapter.prerequisites.length).toBeGreaterThan(0)
    expect(chapter.sections.some(section => section.level === 'advanced')).toBe(true)
    expect(blocksOf(chapter).some(block => block.type === 'diagram')).toBe(true)
    expect(blocksOf(chapter).some(block => block.type === 'example')).toBe(true)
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

  it('has at least six quiz questions with exactly one correct, explained option', () => {
    expect(chapter.quiz.length).toBeGreaterThanOrEqual(6)
    expect(new Set(chapter.quiz.map(question => question.id)).size).toBe(chapter.quiz.length)
    for (const question of chapter.quiz) {
      expect(question.options.length).toBeGreaterThanOrEqual(3)
      expect(question.options.length).toBeLessThanOrEqual(4)
      expect(question.options.filter(option => option.correct)).toHaveLength(1)
      for (const option of question.options) expect(option.explanation.trim()).not.toBe('')
    }
  })

  it('cites 2 to 6 https references', () => {
    expect(chapter.references.length).toBeGreaterThanOrEqual(2)
    expect(chapter.references.length).toBeLessThanOrEqual(6)
    for (const reference of chapter.references) expect(reference.url).toMatch(/^https:\/\//)
  })

  it('links to valid analyser sections and samples', () => {
    expect(chapter.analyserLinks.length).toBeGreaterThanOrEqual(1)
    expect(chapter.analyserLinks.length).toBeLessThanOrEqual(3)
    for (const link of allLinks(chapter)) {
      expect(sections).toContain(link.section)
      if (link.sampleId) expect(sampleIds).toContain(link.sampleId)
    }
  })

  it('uses only reserved example IPv4 addresses in code samples', () => {
    const code = blocksOf(chapter)
      .flatMap(block => (block.type === 'example' || block.type === 'code') && block.code ? [block.code] : [])
      .join('\n')
    const ips = code.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) ?? []
    for (const ip of ips) {
      expect(ip).toMatch(/^(192\.0\.2|198\.51\.100|203\.0\.113)\.|^(10|127)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./)
    }
  })
})
