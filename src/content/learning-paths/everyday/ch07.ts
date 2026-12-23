import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'everyday-ch07', pathId: 'everyday', number: 7,
  title: 'What to Do When You Receive a Suspicious Email', summary: 'Pause, check through a trusted channel, and report without interacting with suspicious content.',
  audience: 'Anyone who uses email; no security experience needed.', difficulty: 'beginner', estimatedMinutes: 12,
  introduction: [
    'An unexpected message may leave you unsure whether something important needs attention. You can check the underlying issue without responding to the message itself.',
    'You do not have to decide with certainty whether a message is a scam before reporting it. Preserve useful evidence when needed and follow the instructions of your provider or workplace.',
  ],
  objectives: ['Avoid interacting with suspicious links, attachments and reply addresses.', 'Check a request independently and report a concern.', 'Preserve relevant evidence safely when an incident or investigation requires it.'],
  prerequisites: ['Recognising Phishing is helpful but not required.'],
  sections: [
    { id: 'stop', title: 'Stop interacting with the message', level: 'core', blocks: [
      { type: 'paragraph', text: 'Do not reply, call a number in the message, scan its QR code, select links or open attachments. Do not select an unsubscribe link in a suspicious email: it is still a link supplied by the sender. If you have already interacted, stop and move to the next chapter for recovery steps.' },
      { type: 'example', title: 'Fictional bank warning', text: 'A message says Fictional Bank has detected a problem and asks for a reply. Instead of responding, you leave the message alone and open your bank’s familiar app to check for notices.' },
    ] },
    { id: 'verify', title: 'Verify through a trusted route', level: 'core', blocks: [
      { type: 'paragraph', text: 'Use a number from your bank card, an existing statement, a saved contact, or the app and website you normally use. For a colleague or friend, use a number already in your contacts or speak in person. Do not rely on new contact details supplied in the suspicious message.' },
      { type: 'callout', tone: 'info', text: 'If the issue really is urgent, check it promptly through the trusted route. Pausing to verify does not mean ignoring a real problem.' },
    ] },
    { id: 'report', title: 'Report, preserve and then remove', level: 'core', blocks: [
      { type: 'diagram', title: 'A practical response', description: 'The exact reporting process depends on your mail provider, workplace and location.', steps: [
        { label: 'Report', detail: 'Use your mail app’s phishing report button or your workplace’s reporting process.' }, { label: 'Preserve if needed', detail: 'Follow instructions for keeping the original message or relevant details without opening links or files.' }, { label: 'Remove when appropriate', detail: 'After reporting and any required preservation, delete the message or follow your organisation’s instructions.' },
      ] },
      { type: 'paragraph', text: 'If money, an account or a work device may be affected, tell the relevant bank, provider or IT team promptly; do not wait to assemble perfect evidence. Record what you did and when, as accurately as you can. The original message, including its headers, may help an authorised investigator.' },
      { type: 'paragraph', text: 'Keep evidence private and share it only with the appropriate organisation using its approved process. Screenshots may help record what you saw, but avoid capturing or sending passwords, codes or unrelated personal information. Do not forward dangerous content to friends.' },
    ] },
    { id: 'more-detail', title: 'Reporting depends on location', level: 'advanced', blocks: [
      { type: 'paragraph', text: 'Reporting a suspicious email and reporting financial crime are not always the same process. Your mail provider or employer may accept the message; national reporting services differ by country. Use the official guidance for your location and follow workplace rules for work messages.' },
    ] },
  ],
  keyTerms: [
    { term: 'Trusted channel', definition: 'A contact method you already know is genuine, independent of the suspicious message.' },
    { term: 'Report phishing', definition: 'Tell a provider, employer or relevant service about a suspicious message.' },
    { term: 'Evidence', definition: 'Information that may help explain what happened, such as the original message and timing.' },
    { term: 'Header', definition: 'Message information such as sender and delivery fields.' },
    { term: 'QR code', definition: 'A scannable image that can contain a link or other information.' },
  ],
  misconceptions: [
    { misconception: 'I must click a link to find out if it is dangerous.', correction: 'Do not test a suspicious link; check the underlying issue through a trusted route.' },
    { misconception: 'I should forward the attachment to friends to ask for advice.', correction: 'Avoid spreading suspicious files; use an authorised reporting process.' },
    { misconception: 'I need absolute proof before reporting.', correction: 'Appropriate teams can investigate concerns even when you are unsure.' },
  ],
  exercise: {
    title: 'Respond to an unexpected alert',
    scenario: 'The fictional bank sample asks you to review your account, and the reply address differs from the sender domain.',
    tasks: ['List the first actions you would take without interacting with the message.', 'Explain how you would report and preserve the message if your bank asks for it.'],
    solution: ['Leave links, attachments and reply controls alone. Open the bank’s known app or call the number on your card to check.', 'Use the provider’s or bank’s approved reporting process. Preserve the original as instructed, without exposing passwords or codes; remove it when preservation is no longer needed.'],
    analyserLink: { label: 'Fictional bank message', description: 'Inspect the sample without opening links.', section: 'identity', sampleId: 'spoofed-bank' },
  },
  quiz: [
    { id: 'everyday-07-q1', question: 'What should you do with a suspicious unsubscribe link?', options: [
      { id: 'a', text: 'Leave it alone and use the report control.', correct: true, explanation: 'An unsubscribe link is still a sender-supplied link and may be unsafe.' },
      { id: 'b', text: 'Select it to confirm the sender is genuine.', correct: false, explanation: 'Selecting the link could take you to a harmful or deceptive site.' },
      { id: 'c', text: 'Send it to friends to test.', correct: false, explanation: 'Sharing the link spreads the potential risk to other people.' },
    ] },
    { id: 'everyday-07-q2', question: 'How can you check an unexpected bank alert?', options: [
      { id: 'a', text: 'Open your known bank app or call the number on your card.', correct: true, explanation: 'These routes do not rely on contact information supplied by the message.' },
      { id: 'b', text: 'Reply to the sender with your account password.', correct: false, explanation: 'The sender could be an impostor and passwords should remain private.' },
      { id: 'c', text: 'Call the number in the suspicious message.', correct: false, explanation: 'A suspicious message may give a number controlled by a scammer.' },
    ] },
    { id: 'everyday-07-q3', question: 'What should you do if evidence is needed?', options: [
      { id: 'a', text: 'Follow the investigator’s instructions to preserve it privately.', correct: true, explanation: 'The original message and timing can help, but should go only to appropriate recipients.' },
      { id: 'b', text: 'Publish the full email and your recovery codes.', correct: false, explanation: 'Publishing private information or recovery codes can cause further harm.' },
      { id: 'c', text: 'Open all attachments before making a report.', correct: false, explanation: 'Opening suspicious attachments is not necessary to preserve or report them.' },
    ] },
  ],
  summaryPoints: ['Do not interact with suspicious links, attachments, QR codes or reply details.', 'Verify separately using information already trusted.', 'Report, preserve evidence if needed, and remove the message when appropriate.'],
  references: [
    { title: 'Report a scam email', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/phishing-scams/report-scam-email' },
    { title: 'Recognize and report phishing', publisher: 'CISA', url: 'https://www.cisa.gov/audiences/individuals-and-families/recognize-and-report-phishing' },
  ],
  analyserLinks: [{ label: 'Inspect the bank example', description: 'Explore a fictional message without following its content.', section: 'identity', sampleId: 'spoofed-bank' }],
}

export default chapter
