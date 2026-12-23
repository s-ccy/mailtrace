import { describe, expect, it } from 'vitest'
import { analyseMessage } from '../../../src/core/analysis'
import { compareAnalyses } from '../../../src/core/comparison'
import { LEGITIMATE, message, trusted } from '../analysis/helpers'

describe('compareAnalyses', () => {
  const side = (label: string, headers: string) => {
    const msg = message(headers)
    return { label, message: msg, result: analyseMessage(msg, trusted()) }
  }

  it('reports identical fields for the same message', () => {
    const left = side('Known good', LEGITIMATE)
    const result = compareAnalyses(left, side('Same', LEGITIMATE))
    expect(result.rows.every(r => r.status === 'identical' || r.status === 'absent')).toBe(true)
    expect(result.rows.some(r => r.significant)).toBe(false)
    expect(result.leftLabel).toBe('Known good')
  })

  it('marks significant identity and authentication differences with neutral notes', () => {
    const suspect = LEGITIMATE
      .replace('From: Northwind Bank <alerts@northwind-bank.example>', 'From: Northwind Bank <alerts@n0rthwind-bank.example>\nReply-To: help@freemail.example')
      .replace('dmarc=pass header.from=northwind-bank.example', 'dmarc=fail header.from=n0rthwind-bank.example')
    const result = compareAnalyses(side('Known good', LEGITIMATE), side('Suspect', suspect))
    const byField = Object.fromEntries(result.rows.map(r => [r.field, r]))
    expect(byField['From domain'].status).toBe('different')
    expect(byField['From domain'].significant).toBe(true)
    expect(byField['Reply-To'].status).toBe('only-right')
    expect(byField.DMARC.significant).toBe(true)
    expect(byField['Hop count'].status).toBe('identical')
    expect(result.summary.join(' ')).toMatch(/not as proof/)
    for (const row of result.rows.filter(r => r.significant)) expect(row.note).not.toMatch(/malicious|phishing/i)
  })
})
