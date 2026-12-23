import type { LabScenario } from '../types'

export const LAB_SCENARIOS: LabScenario[] = [
  {
    id: 'invoice-reply', number: 1, title: 'Invoice reply destination', difficulty: 'beginner',
    objectives: ['Compare sender and reply identities and explain reported authentication.'],
    background: 'A fictional accounts team reports an unexpected invoice notification.',
    sampleId: 'reply-to-mismatch',
    tasks: ['Compare the From and Reply-To domains.', 'Find the reported DMARC result and identify its reporter.'],
    indicators: ['Reply-To differs from From.', 'Authentication-Results contains reported results.'],
    correctFindings: ['The visible sender uses example.org and replies go to example.net.', 'The message reports DMARC fail.'],
    interpretation: ['A mismatch and a reported failure warrant investigation, but neither proves fraud on its own.'],
    commonMistakes: ['Assuming the reported result has been independently verified.'],
    recommendedSteps: ['Verify the invoice through a previously established contact.', 'Record evidence and follow local escalation procedures.'],
    questions: [{
      id: 'invoice-reply-q1', question: 'Where should you verify the invoice?',
      options: [
        { id: 'a', text: 'Through an established independent contact.', correct: true, explanation: 'A known contact avoids relying on the unverified reply address.' },
        { id: 'b', text: 'Only by replying to the message.', correct: false, explanation: 'The reply destination is one of the disputed fields.' },
      ],
    }],
  },
  {
    id: 'routine-message', number: 2, title: 'Routine company message', difficulty: 'beginner',
    objectives: ['Recognise matching identities without treating them as proof of safety.'],
    background: 'A fictional colleague reports a routine-looking meeting message.',
    sampleId: 'legitimate-corporate',
    tasks: ['Compare From and Reply-To.', 'Read the reported authentication results and their provenance.'],
    indicators: ['From and Reply-To use example.com.', 'The receiving service reports authentication passes.'],
    correctFindings: ['The visible sender and reply domains match.', 'Authentication passes are reported claims.'],
    interpretation: ['Matching identities and reported passes do not guarantee that the content or account is safe.'],
    commonMistakes: ['Treating a pass as an assurance that the message is harmless.'],
    recommendedSteps: ['Consider the request and context before taking action.'],
    questions: [{
      id: 'routine-q1', question: 'What does reported DMARC pass establish about the content?',
      options: [
        { id: 'a', text: 'It does not establish that the content is safe.', correct: true, explanation: 'Authentication does not assess intent or message safety.' },
        { id: 'b', text: 'It guarantees the sender account is uncompromised.', correct: false, explanation: 'A compromised account may authenticate successfully.' },
      ],
    }],
  },
  {
    id: 'bank-impersonation', number: 3, title: 'Suspected bank impersonation', difficulty: 'intermediate',
    objectives: ['Investigate reported authentication failures and a reply-domain mismatch.'],
    background: 'A fictional bank notification is reported by an analyst.',
    sampleId: 'spoofed-bank',
    tasks: ['Identify the visible sender and reply domains.', 'Check the reported SPF and DMARC results.'],
    indicators: ['The From and Reply-To domains differ.', 'The receiving service reports SPF and DMARC failure.'],
    correctFindings: ['The sample reports SPF fail and DMARC fail.', 'Replies are directed to a different domain.'],
    interpretation: ['These are indicators of possible impersonation; confirm the reporter and business context.'],
    commonMistakes: ['Treating a reported authentication result as a verified fact.'],
    recommendedSteps: ['Use independently established bank contact details.', 'Escalate according to the response plan.'],
    questions: [{
      id: 'bank-q1', question: 'What must be checked before relying on Authentication-Results?',
      options: [
        { id: 'a', text: 'Whether the reporting service is trusted.', correct: true, explanation: 'Untrusted message headers can contain forged results.' },
        { id: 'b', text: 'Only whether the subject looks official.', correct: false, explanation: 'A subject does not establish who added the authentication result.' },
      ],
    }],
  },
  {
    id: 'signed-message', number: 4, title: 'Signed demonstration message', difficulty: 'intermediate',
    objectives: ['Distinguish a valid signature from a verdict on message safety.'],
    background: 'A fictional newsletter carries a DKIM signature for a training domain.',
    sampleId: 'dkim-verifiable',
    tasks: ['Inspect the signature and its signing domain.', 'If desired, verify it with the offline demonstration resolver.'],
    indicators: ['The demonstration resolver contains a public key for the fictional selector.'],
    correctFindings: ['The sample signature can be verified using the matching demonstration record.'],
    interpretation: ['A valid signature authenticates selected message data for a signing domain, not the safety of its contents.'],
    commonMistakes: ['Assuming a valid signature establishes that the author or content is trustworthy.'],
    recommendedSteps: ['Evaluate the message context and requests independently.'],
    questions: [{
      id: 'signed-q1', question: 'What does a valid DKIM signature imply?',
      options: [
        { id: 'a', text: 'Selected message data verifies against the signing domain’s published key.', correct: true, explanation: 'A valid signature does not establish the safety of the content.' },
        { id: 'b', text: 'The message cannot be fraudulent.', correct: false, explanation: 'Signed mail can still contain harmful or deceptive requests.' },
      ],
    }],
  },
]

export function getLabScenario(id: string): LabScenario | undefined {
  return LAB_SCENARIOS.find(scenario => scenario.id === id)
}
