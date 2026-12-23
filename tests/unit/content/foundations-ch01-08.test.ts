import { describe, expect, it } from 'vitest'
import type { Chapter } from '../../../src/content/types'
import { SAMPLE_IDS } from '../../../src/content/types'
import { ANALYSER_SECTIONS } from '../../../src/core/analysis/types'
import ch01 from '../../../src/content/learning-paths/foundations/ch01'
import ch02 from '../../../src/content/learning-paths/foundations/ch02'
import ch03 from '../../../src/content/learning-paths/foundations/ch03'
import ch04 from '../../../src/content/learning-paths/foundations/ch04'
import ch05 from '../../../src/content/learning-paths/foundations/ch05'
import ch06 from '../../../src/content/learning-paths/foundations/ch06'
import ch07 from '../../../src/content/learning-paths/foundations/ch07'
import ch08 from '../../../src/content/learning-paths/foundations/ch08'

const chapters: Chapter[] = [ch01, ch02, ch03, ch04, ch05, ch06, ch07, ch08]

const RESERVED_DOMAIN = /(^|\.)(example|test|invalid|localhost)$|(^|\.)example\.(com|net|org)$/i

function allText(chapter: Chapter): string {
  return JSON.stringify(chapter)
}

describe('foundations chapters 1–8', () => {
  it.each(chapters.map((c, i) => [i + 1, c] as const))('chapter %i has the expected identity', (n, chapter) => {
    expect(chapter.pathId).toBe('foundations')
    expect(chapter.number).toBe(n)
    expect(chapter.id).toBe(`foundations-ch${String(n).padStart(2, '0')}`)
  })

  it('has unique quiz question ids across chapters', () => {
    const ids = chapters.flatMap(c => c.quiz.map(q => q.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  for (const chapter of chapters) {
    describe(chapter.id, () => {
      const blocks = chapter.sections.flatMap(s => s.blocks)

      it('has the required structure', () => {
        expect(chapter.title.length).toBeGreaterThan(0)
        expect(chapter.introduction.length).toBeGreaterThan(0)
        expect(chapter.objectives.length).toBeGreaterThanOrEqual(3)
        expect(chapter.prerequisites.length).toBeGreaterThan(0)
        expect(chapter.sections.some(s => s.level === 'advanced')).toBe(true)
        expect(blocks.some(b => b.type === 'diagram')).toBe(true)
        expect(blocks.some(b => b.type === 'example')).toBe(true)
        expect(chapter.keyTerms.length).toBeGreaterThanOrEqual(5)
        expect(chapter.misconceptions.length).toBeGreaterThanOrEqual(3)
        expect(chapter.exercise.tasks.length).toBeGreaterThan(0)
        expect(chapter.exercise.solution.length).toBeGreaterThan(0)
        expect(chapter.summaryPoints.length).toBeGreaterThan(0)
        expect(new Set(chapter.sections.map(s => s.id)).size).toBe(chapter.sections.length)
      })

      it('has diagrams with steps', () => {
        for (const b of blocks) if (b.type === 'diagram') expect(b.steps.length).toBeGreaterThanOrEqual(3)
      })

      it('has at least five well-formed quiz questions', () => {
        expect(chapter.quiz.length).toBeGreaterThanOrEqual(5)
        for (const q of chapter.quiz) {
          expect(q.options.length).toBeGreaterThanOrEqual(3)
          expect(q.options.length).toBeLessThanOrEqual(4)
          expect(q.options.filter(o => o.correct)).toHaveLength(1)
          expect(new Set(q.options.map(o => o.id)).size).toBe(q.options.length)
          for (const o of q.options) expect(o.explanation.trim().length).toBeGreaterThan(10)
        }
      })

      it('has 2–6 https references', () => {
        expect(chapter.references.length).toBeGreaterThanOrEqual(2)
        expect(chapter.references.length).toBeLessThanOrEqual(6)
        for (const r of chapter.references) expect(r.url).toMatch(/^https:\/\//)
      })

      it('links to the analyser with valid sections and sample ids', () => {
        expect(chapter.analyserLinks.length).toBeGreaterThanOrEqual(1)
        expect(chapter.analyserLinks.length).toBeLessThanOrEqual(3)
        const links = [...chapter.analyserLinks, ...(chapter.exercise.analyserLink ? [chapter.exercise.analyserLink] : [])]
        for (const link of links) {
          expect(ANALYSER_SECTIONS).toContain(link.section)
          if (link.sampleId) expect(SAMPLE_IDS).toContain(link.sampleId)
        }
      })

      it('uses only reserved example domains in email addresses', () => {
        const domains = [...allText(chapter).matchAll(/[\w.+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)].map(m => m[1].toLowerCase())
        for (const d of domains) expect(d).toMatch(RESERVED_DOMAIN)
      })

      it('does not present RFC 7489 or pct as current DMARC', () => {
        const text = allText(chapter)
        expect(text).not.toMatch(/pct=\d/)
        if (/RFC 7489/.test(text)) expect(text).toMatch(/RFC 9989/)
      })

      it('keeps inline markup simple (no HTML)', () => {
        expect(allText(chapter)).not.toMatch(/<\/?(script|div|span|a|p|br|b|i)\b[^>]*>/i)
      })
    })
  }
})
