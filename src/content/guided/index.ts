import type { GuidedStep, SampleId } from '../types'

export const GUIDED_SAMPLE_ID: SampleId = 'reply-to-mismatch'

export const GUIDED_STEPS: GuidedStep[] = [
  {
    id: 'overview', number: 1, title: 'Review the overview', analyserSection: 'overview',
    whatToInvestigate: ['Identify the input, subject and available evidence.', 'Read the uncertainty and checks that could not be performed.'],
    whyItMatters: 'An assessment summarises indicators; it is not a verdict.',
    examples: ['The fictional message is an invoice notification.'],
    question: {
      id: 'guided-overview', question: 'What does an analyser assessment establish?',
      options: [
        { id: 'a', text: 'It summarises indicators and their limitations.', correct: true, explanation: 'A summary helps prioritise further investigation.' },
        { id: 'b', text: 'It proves malicious intent.', correct: false, explanation: 'The available evidence may have benign explanations.' },
      ],
    },
  },
  {
    id: 'headers', number: 2, title: 'Inspect the headers', analyserSection: 'headers',
    whatToInvestigate: ['Compare From, Reply-To and Authentication-Results.', 'Keep the original fields as evidence.'],
    whyItMatters: 'Message fields can be added by different systems and should not all be trusted equally.',
    examples: ['The visible sender is accounts@example.org; replies go to support@example.net.'],
    question: {
      id: 'guided-headers', question: 'Which field suggests where a reply should go?',
      options: [
        { id: 'a', text: 'Reply-To', correct: true, explanation: 'Reply-To specifies a suggested reply address.' },
        { id: 'b', text: 'Message-ID', correct: false, explanation: 'Message-ID identifies a message; it is not the reply destination.' },
      ],
    },
  },
  {
    id: 'routing', number: 3, title: 'Reconstruct the route', analyserSection: 'routing',
    whatToInvestigate: ['Read the listed Received hop and its timestamp.', 'Consider where your trusted infrastructure begins.'],
    whyItMatters: 'Headers below the trust boundary can be forged; listed hops are not a complete physical route.',
    examples: ['The sample records a hop from relay.example.net to mx.example.org.'],
    question: {
      id: 'guided-routing', question: 'Does the listed route prove the full physical path?',
      options: [
        { id: 'a', text: 'No; it is a reconstruction from potentially incomplete or untrusted fields.', correct: true, explanation: 'The fields do not guarantee a complete or authentic network path.' },
        { id: 'b', text: 'Yes; every transit system must appear.', correct: false, explanation: 'Headers can be missing, modified or forged.' },
      ],
    },
  },
  {
    id: 'authentication', number: 4, title: 'Read authentication claims', analyserSection: 'authentication',
    whatToInvestigate: ['Find the reported SPF and DMARC results.', 'Note the identities each result refers to.'],
    whyItMatters: 'SPF concerns an SMTP identity; DMARC considers authentication aligned with the visible From domain.',
    examples: ['The sample reports SPF pass and DMARC fail.'],
    question: {
      id: 'guided-authentication', question: 'What does an SPF pass alone prove about the visible From?',
      options: [
        { id: 'a', text: 'Nothing by itself; the SPF identity may differ.', correct: true, explanation: 'SPF and the visible From can refer to different domains.' },
        { id: 'b', text: 'That it is authentic and the content is safe.', correct: false, explanation: 'SPF does not establish either conclusion.' },
      ],
    },
  },
  {
    id: 'trust', number: 5, title: 'Assess provenance and trust', analyserSection: 'authentication',
    whatToInvestigate: ['Find the reporting authserv-id.', 'Decide whether that service is inside your trust boundary.'],
    whyItMatters: 'A reported authentication result is a header claim, not an independent verification.',
    examples: ['The sample names mx.example.org as the reporting service.'],
    question: {
      id: 'guided-trust', question: 'When should a reported result be treated as trustworthy?',
      options: [
        { id: 'a', text: 'Only after establishing the reporter belongs to trusted infrastructure.', correct: true, explanation: 'A sender can include a forged result header.' },
        { id: 'b', text: 'Whenever it says pass.', correct: false, explanation: 'The claimed result does not establish its provenance.' },
      ],
    },
  },
  {
    id: 'alignment', number: 6, title: 'Check identity alignment', analyserSection: 'authentication',
    whatToInvestigate: ['Compare the visible From domain with the reported SPF and DKIM identities.', 'Read whether the organisational-domain calculation is inferred.'],
    whyItMatters: 'A passing authentication identity must align with the author domain to support a DMARC pass.',
    examples: ['The sample reports example.net for SPF and example.org for From.'],
    question: {
      id: 'guided-alignment', question: 'What should you conclude from an offline organisational-domain approximation?',
      options: [
        { id: 'a', text: 'It is an inference with limitations, not a DNS tree-walk result.', correct: true, explanation: 'The offline public-suffix approximation is not independent DNS discovery.' },
        { id: 'b', text: 'It proves the current domain policy.', correct: false, explanation: 'The policy requires a DNS lookup and may change.' },
      ],
    },
  },
  {
    id: 'identity', number: 7, title: 'Compare sender identities', analyserSection: 'identity',
    whatToInvestigate: ['Compare From and Reply-To domains.', 'Consider legitimate services that might account for a difference.'],
    whyItMatters: 'A different reply destination can redirect a conversation, but a mismatch is not conclusive.',
    examples: ['Replies go to example.net rather than the visible example.org domain.'],
    question: {
      id: 'guided-identity', question: 'What is the safest interpretation of the Reply-To mismatch?',
      options: [
        { id: 'a', text: 'It is an indicator that needs context and independent confirmation.', correct: true, explanation: 'Legitimate workflows can also use different reply domains.' },
        { id: 'b', text: 'It proves the message is fraudulent.', correct: false, explanation: 'The mismatch alone is not proof of intent.' },
      ],
    },
  },
  {
    id: 'urls', number: 8, title: 'Review URLs safely', analyserSection: 'urls',
    whatToInvestigate: ['Check the extracted URL list and whether the body was available.', 'Do not open an unknown destination.'],
    whyItMatters: 'The absence of extracted URLs does not establish that a message is safe.',
    examples: ['This sample contains no URL; its risk is an identity mismatch.'],
    question: {
      id: 'guided-urls', question: 'What does an empty extracted URL list prove?',
      options: [
        { id: 'a', text: 'Only that no URLs were found in the analysed content.', correct: true, explanation: 'Other types of risk can exist without a link.' },
        { id: 'b', text: 'That no phishing is possible.', correct: false, explanation: 'Fraudulent requests may have no URL.' },
      ],
    },
  },
  {
    id: 'findings', number: 9, title: 'Evaluate findings', analyserSection: 'findings',
    whatToInvestigate: ['Review evidence, confidence and limitations for each finding.', 'Separate observations from hypotheses.'],
    whyItMatters: 'Indicators and ATT&CK mappings describe evidence-based possibilities, not attribution.',
    examples: ['The mismatch and reported DMARC failure each require context.'],
    question: {
      id: 'guided-findings', question: 'How should an analyst describe a finding?',
      options: [
        { id: 'a', text: 'State the observed evidence and its limitations.', correct: true, explanation: 'This lets others evaluate the conclusion.' },
        { id: 'b', text: 'Present every indicator as confirmed malicious activity.', correct: false, explanation: 'Indicators can have benign explanations.' },
      ],
    },
  },
  {
    id: 'conclusion', number: 10, title: 'Conclude and report', analyserSection: 'overview',
    whatToInvestigate: ['Summarise the evidence and uncertainty.', 'Choose safe next steps according to your organisation’s procedures.'],
    whyItMatters: 'A clear report supports verification, escalation and proportionate response.',
    examples: ['Verify a payment request through a previously established supplier contact.'],
    question: {
      id: 'guided-conclusion', question: 'What is a proportionate next step for an unexpected invoice?',
      options: [
        { id: 'a', text: 'Verify it through a known, independent contact and follow local procedures.', correct: true, explanation: 'Independent confirmation helps avoid acting on an unverified request.' },
        { id: 'b', text: 'Reply to the unverified address to confirm it is genuine.', correct: false, explanation: 'The reply address itself may be the source of the suspicious request.' },
      ],
    },
  },
]
