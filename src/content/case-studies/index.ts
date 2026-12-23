import type { CaseStudy } from '../types'

export const CASE_STUDIES: CaseStudy[] = [
  {
    id: 'invoice-reply-diversion',
    title: 'Unexpected invoice reply address',
    difficulty: 'beginner',
    summary: 'Investigate a fictional invoice message whose reply address differs from its visible sender.',
    background: 'An accounts team receives an unexpected invoice notification and reports it before taking action.',
    initialAlert: { source: 'User report', reportedBy: 'Accounts team', text: 'The sender and reply addresses do not appear to match.' },
    evidence: [{ label: 'Original message', description: 'A fictional message with headers and a short text body.', sampleId: 'reply-to-mismatch' }],
    objectives: ['Compare identities and authentication claims.', 'Document uncertainty and identify a safe verification channel.'],
    steps: [
      { title: 'Triage the report', phase: 'triage', instructions: 'Record what the user received and whether any action has already been taken.', analystNotes: 'The example provides no evidence of a payment or reply.' },
      { title: 'Compare identities', phase: 'investigation', analyserSection: 'identity', instructions: 'Compare From and Reply-To and inspect the reported authentication results.', analystNotes: 'A different reply domain and a reported DMARC failure are indicators, not conclusive proof.' },
      { title: 'Limit exposure', phase: 'containment', instructions: 'Advise the recipient not to reply or change payment details until the request is verified.', analystNotes: 'Use the organisation’s existing response procedures.' },
      { title: 'Escalate with evidence', phase: 'escalation', instructions: 'Send the observed fields, impact and uncertainty to the appropriate response team.', analystNotes: 'Confirm the reporter’s trust before relying on its authentication claims.' },
      { title: 'Document the outcome', phase: 'reporting', instructions: 'Record the independent supplier verification and any decisions when they become available.', analystNotes: 'The synthetic evidence does not establish a final attribution.' },
    ],
    findings: ['From uses example.org; Reply-To uses example.net.', 'The message reports DMARC fail.'],
    falsePositives: ['A legitimate support provider may use a different reply domain.', 'A reported authentication failure may reflect a forwarding or configuration issue.'],
    severity: { level: 'medium', rationale: 'Potential payment diversion justifies timely review; the evidence alone does not establish fraud or impact.' },
    containment: ['Pause the request and do not reply to the unverified address.', 'Verify the invoice using a previously established supplier contact.'],
    escalation: ['Share the original message and findings through approved internal channels.'],
    mitre: [],
    finalReport: {
      summary: 'An unexpected invoice message contains a reply-domain mismatch and a reported DMARC failure.',
      timeline: ['The user reported the message.', 'The analyst compared the available fields.'],
      conclusion: 'Further independent verification is needed; malicious intent is not established by the sample.',
      actions: ['Verify the request independently and record the result.', 'Escalate any confirmed impact according to local procedures.'],
    },
  },
  {
    id: 'reported-authentication-pass',
    title: 'Routine message with reported passes',
    difficulty: 'beginner',
    summary: 'Assess a fictional routine message without mistaking reported authentication passes for proof of safety.',
    background: 'A user asks the SOC to check an unexpected meeting message.',
    initialAlert: { source: 'User report', reportedBy: 'Recipient', text: 'I was not expecting this meeting note.' },
    evidence: [{ label: 'Reported message', description: 'A fictional message with matching sender and reply domains.', sampleId: 'legitimate-corporate' }],
    objectives: ['Read reported authentication with provenance.', 'Distinguish lack of indicators from proof of safety.'],
    steps: [
      { title: 'Triage', phase: 'triage', instructions: 'Establish the user’s concern and preserve the original message.', analystNotes: 'Unexpected content alone does not establish malicious intent.' },
      { title: 'Inspect the message', phase: 'investigation', analyserSection: 'authentication', instructions: 'Review the reported authentication results and compare sender identities.', analystNotes: 'A reported pass depends on the trustworthiness of its reporter.' },
      { title: 'Protect the recipient', phase: 'containment', instructions: 'Advise the user not to act on an unexpected request until they recognise it.', analystNotes: 'Avoid broad disruptive actions without supporting evidence.' },
      { title: 'Escalate if needed', phase: 'escalation', instructions: 'Escalate if independent checks reveal suspicious behaviour or impact.', analystNotes: 'No impact is established by this sample.' },
      { title: 'Record findings', phase: 'reporting', instructions: 'Record the evidence and any remaining uncertainty.', analystNotes: 'A valid or reported authentication pass is not a content-safety verdict.' },
    ],
    findings: ['The From and Reply-To domains match.', 'The message reports SPF, DKIM and DMARC passes.'],
    falsePositives: ['An unexpected meeting note can be legitimate.'],
    severity: { level: 'low', rationale: 'The sample provides no specific evidence of compromise or malicious content.' },
    containment: ['Use normal caution while confirming the context.'],
    escalation: ['Escalate if new evidence or organisational procedures require it.'],
    mitre: [],
    finalReport: {
      summary: 'A routine-looking message was reviewed after a user report.',
      timeline: ['The user reported the message.', 'The analyst reviewed the reported results.'],
      conclusion: 'No malicious intent is established; authentication alone cannot prove safety.',
      actions: ['Confirm context through an established channel if needed.'],
    },
  },
]

export function getCaseStudy(id: string): CaseStudy | undefined {
  return CASE_STUDIES.find(study => study.id === id)
}
