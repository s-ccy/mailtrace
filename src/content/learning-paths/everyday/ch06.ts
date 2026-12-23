import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'everyday-ch06', pathId: 'everyday', number: 6,
  title: 'Safe Email Habits', summary: 'Build simple routines for verifying requests, handling files and protecting personal information.',
  audience: 'Anyone who uses email; no security experience needed.', difficulty: 'beginner', estimatedMinutes: 12,
  introduction: [
    'You do not need to investigate every email in detail. A few habits can make ordinary decisions safer without making email difficult to use.',
    'Pay special attention when a message asks you to sign in, move money, send personal information or open an unexpected file.',
  ],
  objectives: ['Verify sensitive requests independently.', 'Handle payment changes, sign-ins and attachments safely.', 'Limit information shared and report suspicious messages.'],
  prerequisites: ['Recognising Phishing and Safe Links and Attachments are helpful but not required.'],
  sections: [
    { id: 'pause', title: 'Pause when the request changes', level: 'core', blocks: [
      { type: 'paragraph', text: 'Consider whether you expected the message and whether its request fits what you know. A routine conversation can suddenly request a new bank account, a password reset or a private document. A familiar name is helpful context, but it does not replace checking a sensitive change.' },
      { type: 'diagram', title: 'A useful everyday habit', description: 'Use this short sequence for unexpected sensitive requests.', steps: [
        { label: 'Notice', detail: 'Identify what the message wants you to do.' }, { label: 'Verify separately', detail: 'Use an established number, app or in-person conversation.' }, { label: 'Act or report', detail: 'Follow the verified process or report the suspicious message.' },
      ] },
    ] },
    { id: 'payments', title: 'Money and sign-in requests', level: 'core', blocks: [
      { type: 'example', title: 'Fictional payment change', text: 'A supplier sends a message claiming its bank account has changed. Before paying, the recipient calls a supplier contact using a number already on file and follows the usual payment approval process.' },
      { type: 'paragraph', text: 'Do not use a new phone number or reply address supplied in that same request as your only check. For account alerts, open the service using its app or a bookmark you already trust. Do not submit a password or one-time code through a link in an unexpected email.' },
    ] },
    { id: 'files-and-data', title: 'Files, information and reporting', level: 'core', blocks: [
      { type: 'paragraph', text: 'Before opening an unexpected attachment, confirm the sender intended to send it through a known channel. Never enable macros or run a file simply because a message says it is necessary. For work messages, follow your organisation’s handling and reporting rules.' },
      { type: 'paragraph', text: 'Share only the information needed for a verified purpose. A request for identity documents, bank details, a password or a sign-in code deserves special care. Use an established secure process rather than replying with sensitive details.' },
      { type: 'callout', tone: 'tip', text: 'Use your email provider’s report-phishing control or your workplace’s reporting process. You do not need to prove a message is malicious before raising a concern.' },
    ] },
    { id: 'more-detail', title: 'Be careful with message forwarding', level: 'advanced', blocks: [
      { type: 'paragraph', text: 'A message can contain other people’s addresses, sensitive documents or private links. Follow your organisation’s policy and the reporting service’s instructions before forwarding; share only what is needed and do not send a suspicious attachment to friends for a second opinion.' },
    ] },
  ],
  keyTerms: [
    { term: 'Verification', definition: 'Checking that a request is genuine using a trusted source.' },
    { term: 'Payment change', definition: 'A request to use different payment details or a different recipient.' },
    { term: 'Personal information', definition: 'Information that identifies someone or reveals private details.' },
    { term: 'Sign-in code', definition: 'A temporary code used to help access an account.' },
    { term: 'Report phishing', definition: 'Notify a mail provider, workplace or appropriate reporting service about a suspicious message.' },
  ],
  misconceptions: [
    { misconception: 'A reply from the same conversation proves a payment change.', correction: 'An account can be compromised; confirm changes through a known channel.' },
    { misconception: 'A report requires proof of a scam.', correction: 'Report concerns using the appropriate process even when you are unsure.' },
    { misconception: 'A security code is harmless if it expires soon.', correction: 'A criminal may use a valid code immediately; keep it private.' },
  ],
  exercise: {
    title: 'An invoice with a changed reply address',
    scenario: 'The fictional invoice sample has a different reply address. Imagine it also asks you to send bank details.',
    tasks: ['Decide whether to reply with the information.', 'Describe the check you would use before any payment or disclosure.'],
    solution: ['Do not reply with bank details. The address difference warrants attention but does not prove a scam.', 'Contact the supplier using previously verified details and use your established approval and reporting process.'],
    analyserLink: { label: 'Invoice identity comparison', description: 'Inspect the sample before considering the fictional follow-up request.', section: 'identity', sampleId: 'reply-to-mismatch' },
  },
  quiz: [
    { id: 'everyday-06-q1', question: 'A supplier asks to change bank details. How do you verify it?', options: [
      { id: 'a', text: 'Call a known supplier number and follow approval procedures.', correct: true, explanation: 'A previously established contact is independent of the new request.' },
      { id: 'b', text: 'Reply to the same email asking whether it is real.', correct: false, explanation: 'An impostor controlling the conversation can claim it is real.' },
      { id: 'c', text: 'Use the new number in the request as the only check.', correct: false, explanation: 'The supplied number could be controlled by the requester.' },
    ] },
    { id: 'everyday-06-q2', question: 'How much personal information should you send?', options: [
      { id: 'a', text: 'Only what is needed for a verified purpose through an established process.', correct: true, explanation: 'Limiting disclosure reduces exposure while allowing genuine work to continue.' },
      { id: 'b', text: 'Everything requested if the logo looks familiar.', correct: false, explanation: 'A logo can be copied and does not verify a request.' },
      { id: 'c', text: 'Your sign-in code whenever an email asks.', correct: false, explanation: 'A sign-in code can give someone access to your account.' },
    ] },
    { id: 'everyday-06-q3', question: 'When is it appropriate to report a suspicious message?', options: [
      { id: 'a', text: 'When you have a concern, even if you are unsure.', correct: true, explanation: 'A report lets the appropriate provider or team investigate.' },
      { id: 'b', text: 'Only after proving who sent it.', correct: false, explanation: 'You do not need to identify the sender before reporting a concern.' },
      { id: 'c', text: 'Only after opening every attachment.', correct: false, explanation: 'Opening suspicious attachments is not needed to report and may be unsafe.' },
    ] },
  ],
  summaryPoints: ['Pause at unexpected requests involving money, sign-in or private data.', 'Verify payment changes through a known contact and established process.', 'Leave unexpected files closed until verified; report concerns promptly.'],
  references: [
    { title: 'How to spot a scam', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/phishing-scams/spot-scams' },
    { title: 'Report a scam email', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/phishing-scams/report-scam-email' },
  ],
  analyserLinks: [{ label: 'Investigate invoice addresses', description: 'Compare the fictional sender and reply address.', section: 'identity', sampleId: 'reply-to-mismatch' }],
}

export default chapter
