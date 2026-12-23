import { describe, expect, it } from 'vitest'
import { analyseAuthentication } from '../../../src/core/analysis/authentication/analyse'
import { analyseIdentity } from '../../../src/core/analysis/identity/analyse'
import { analyseAttachment } from '../../../src/core/analysis/attachments/analyse'
import { compareLookalike } from '../../../src/core/analysis/domains'
import { OPTIONS, message } from './helpers'

const identityRules = (headers: string, extraDomains: string[] = []) => {
  const msg = message(headers)
  return analyseIdentity(msg, analyseAuthentication(msg, OPTIONS), { extraDomains: extraDomains.map(domain => ({ domain, source: 'test' })) }).issues
}

describe('compareLookalike', () => {
  it('detects character substitutions, edit distance, suffix swaps and combinations', () => {
    expect(compareLookalike('rnicrosoft.example', 'microsoft.example')?.kind).toBe('substitution')
    expect(compareLookalike('n0rthwind.example', 'northwind.example')?.kind).toBe('substitution')
    expect(compareLookalike('northwnd.example', 'northwind.example')?.kind).toBe('edit-distance')
    expect(compareLookalike('northwind.test', 'northwind.example')?.kind).toBe('same-name-different-suffix')
    expect(compareLookalike('northwind-secure.example', 'northwind.example')?.kind).toBe('combination')
    expect(compareLookalike('northwind.example', 'northwind.example')).toBeUndefined()
    expect(compareLookalike('contoso.example', 'northwind.example')).toBeUndefined()
  })
})

describe('analyseIdentity', () => {
  it('detects a lookalike From domain against a link domain', () => {
    const issues = identityRules('From: Support <support@northwlnd-bank.example>', ['northwind-bank.example'])
    expect(issues.map(i => i.ruleId)).toContain('identity.lookalike-domain')
  })

  it('detects a homograph From domain', () => {
    const issues = identityRules('From: a@n\u043erthwind.example')
    const lookalike = issues.find(i => i.ruleId === 'identity.lookalike-domain')
    expect(lookalike?.severity).toBe('high')
  })

  it('detects Reply-To mismatch and free-mail Reply-To with legitimate explanations', () => {
    const issues = identityRules('From: CEO <ceo@northwind.example>\nReply-To: ceo.northwind@gmail.com')
    const ids = issues.map(i => i.ruleId)
    expect(ids).toContain('identity.reply-to-mismatch')
    expect(ids).toContain('identity.freemail-reply-to')
    expect(issues.every(i => i.legitimateExplanations.length > 0)).toBe(true)
  })

  it('does not flag Reply-To in the same organisational domain', () => {
    expect(identityRules('From: a@news.northwind.example\nReply-To: b@support.northwind.example').map(i => i.ruleId)).not.toContain('identity.reply-to-mismatch')
  })

  it('detects a display name containing a different address', () => {
    const issues = identityRules('From: "ceo@northwind.example" <attacker@freemail.example>')
    expect(issues.map(i => i.ruleId)).toContain('identity.display-name-address')
    expect(identityRules('From: "alerts@northwind.example" <alerts@northwind.example>').map(i => i.ruleId)).not.toContain('identity.display-name-address')
  })

  it('reports Return-Path and Sender differences as informational', () => {
    const issues = identityRules('From: a@northwind.example\nSender: b@esp.example\nReturn-Path: <bounce@esp.example>')
    expect(issues.find(i => i.ruleId === 'identity.return-path-mismatch')?.severity).toBe('informational')
    expect(issues.find(i => i.ruleId === 'identity.sender-mismatch')?.severity).toBe('informational')
  })
})

describe('analyseAttachment', () => {
  const ids = (filename: string, mimeType = 'application/octet-stream') => analyseAttachment({ filename, mimeType, size: 10, warnings: [] }).indicators.map(i => i.ruleId)

  it('detects double extensions and executables', () => {
    expect(ids('invoice.pdf.exe')).toEqual(expect.arrayContaining(['attachments.double-extension', 'attachments.executable']))
    expect(ids('photo\u202Egpj.exe')).toContain('attachments.double-extension')
    expect(ids('report.final.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toEqual([])
  })

  it('detects disk images, shortcuts, macros, archives and HTML/SVG', () => {
    expect(ids('setup.iso')).toContain('attachments.executable')
    expect(ids('document.lnk')).toContain('attachments.executable')
    expect(ids('budget.xlsm')).toContain('attachments.macro-enabled')
    expect(analyseAttachment({ filename: 'old.doc', mimeType: 'application/msword', size: 1, warnings: [] }).indicators[0].severity).toBe('low')
    expect(ids('files.zip')).toContain('attachments.archive')
    expect(ids('secure-message.html', 'text/html')).toContain('attachments.html')
    expect(ids('logo.svg', 'image/svg+xml')).toContain('attachments.html')
  })

  it('detects MIME type mismatches but tolerates generic types', () => {
    expect(ids('invoice.pdf', 'text/html')).toContain('attachments.mime-mismatch')
    expect(ids('invoice.pdf', 'application/octet-stream')).not.toContain('attachments.mime-mismatch')
    expect(ids('invoice.pdf', 'application/pdf')).toEqual([])
    expect(ids('run.exe', 'application/pdf')).toContain('attachments.mime-mismatch')
  })
})
