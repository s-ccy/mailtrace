import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'everyday-ch03', pathId: 'everyday', number: 3,
  title: 'Social Engineering', summary: 'Understand how an invented story or a trusted identity can be used to manipulate a decision.',
  audience: 'Anyone who uses email; no security experience needed.', difficulty: 'beginner', estimatedMinutes: 12,
  introduction: [
    'Social engineering means manipulating people into doing something they would not normally do. The attacker relies on a convincing story, not just technology.',
    'Being caught out is not a sign of foolishness. A careful, independent check is a normal part of dealing with unusual requests, especially when money or private information is involved.',
  ],
  objectives: ['Recognise pressure using authority, fear, curiosity or urgency.', 'Describe business email compromise in everyday language.', 'Respond to unusual requests without relying on the sender’s claimed identity.'],
  prerequisites: ['Understanding Email and Recognising Phishing are helpful but not required.'],
  sections: [
    { id: 'pressure', title: 'How pressure changes decisions', level: 'core', blocks: [
      { type: 'paragraph', text: 'Someone posing as an official might say that a fine is due now. Someone posing as a friend might claim to be stranded. An exciting offer may make you curious, while a warning about account closure can create fear. Any of these feelings can make a rushed response seem reasonable.' },
      { type: 'list', items: ['**Authority:** “The director needs this immediately.”', '**Urgency:** “You have ten minutes.”', '**Fear:** “Your account will be closed.”', '**Curiosity or reward:** “See who nominated you for a prize.”'] },
      { type: 'paragraph', text: 'None of these words alone proves fraud. Instead, notice the request and its consequences. Ask yourself: was I expecting this, and can I confirm it in a separate conversation?' },
    ] },
    { id: 'work', title: 'When a business identity is misused', level: 'core', blocks: [
      { type: 'paragraph', text: '**Business email compromise** is fraud using a trusted business identity, either by pretending to be someone or by using a real account without permission. A message may ask staff to change a supplier’s bank details, send payroll information or buy gift cards.' },
      { type: 'example', title: 'Fictional director request', text: 'A message signed “Director, Cedar Workshop” asks a staff member to buy gift cards and keep it secret. The staff member pauses and calls the director on the number in the staff directory. The director did not send the request.' },
      { type: 'paragraph', text: 'This is sometimes called executive or CEO impersonation. The same principle applies outside work: a message claiming to be from a family member can ask for an urgent transfer. A trusted name or a real conversation history is not enough on its own.' },
    ] },
    { id: 'respond', title: 'Build a pause into the process', level: 'core', blocks: [
      { type: 'diagram', title: 'Pause, check, decide', description: 'Take a separate route to confirm an unexpected sensitive request.', steps: [
        { label: 'Pause', detail: 'Do not let secrecy or a deadline prevent a check.' }, { label: 'Check independently', detail: 'Use an existing number or an established in-person process.' }, { label: 'Decide and report', detail: 'Follow your organisation’s process or report the suspicious message in your mail app.' },
      ] },
      { type: 'callout', tone: 'tip', text: 'At work, follow payment approval and reporting procedures even when the request appears to come from a senior person. A genuine colleague should welcome a sensible check.' },
    ] },
    { id: 'more-detail', title: 'Why a real account can mislead', level: 'advanced', blocks: [
      { type: 'paragraph', text: 'An attacker who gains access to a real mailbox may read earlier conversations and send a convincing follow-up. A reply within an existing conversation is therefore useful context, not a guarantee. Confirm unusual changes using a number obtained before the request.' },
    ] },
  ],
  keyTerms: [
    { term: 'Social engineering', definition: 'Manipulating someone into taking an action or sharing information.' },
    { term: 'Business email compromise', definition: 'Fraud that misuses a trusted business email identity.', glossaryId: 'bec' },
    { term: 'Executive impersonation', definition: 'Pretending to be a senior person to influence a request.' },
    { term: 'Authority', definition: 'Claimed importance or official status used to persuade someone.' },
    { term: 'Independent verification', definition: 'Checking a request using a separate trusted contact method.' },
  ],
  misconceptions: [
    { misconception: 'An instruction from a senior person must bypass checks.', correction: 'Established checks are especially important for unusual sensitive requests.' },
    { misconception: 'A message in an existing conversation must be genuine.', correction: 'A mailbox may have been taken over; confirm unexpected changes separately.' },
    { misconception: 'Only inexperienced people are manipulated.', correction: 'A convincing story and pressure can affect anyone.' },
  ],
  exercise: {
    title: 'The changed invoice',
    scenario: 'A fictional invoice message asks you to confirm an invoice. Its From and Reply-To domains differ; a later request asks you to change payment details.',
    tasks: ['Identify what requires a separate check.', 'Choose a safe contact method and explain why.'],
    solution: ['The change of payment details and the different reply domain require care; the difference alone does not establish fraud.', 'Call the supplier on the number already in your records, not a number supplied in the message, and follow payment approval procedures.'],
    analyserLink: { label: 'Invoice identity comparison', description: 'Inspect the fictional invoice addresses.', section: 'identity', sampleId: 'reply-to-mismatch' },
  },
  quiz: [
    { id: 'everyday-03-q1', question: 'What is social engineering?', options: [
      { id: 'a', text: 'Manipulating a person into an action or disclosure.', correct: true, explanation: 'The approach targets a person’s decisions using a convincing story or pressure.' },
      { id: 'b', text: 'Any message with an attachment.', correct: false, explanation: 'Attachments are common and are not themselves a form of manipulation.' },
      { id: 'c', text: 'A normal software update.', correct: false, explanation: 'A genuine update is not the same as a deceptive request.' },
    ] },
    { id: 'everyday-03-q2', question: 'A supposed director asks for a secret urgent payment. What next?', options: [
      { id: 'a', text: 'Confirm using a known number and follow the approval process.', correct: true, explanation: 'A separate channel and established procedure reduce the risk of impersonation.' },
      { id: 'b', text: 'Pay immediately because the sender sounds senior.', correct: false, explanation: 'A senior person’s identity can be impersonated or misused.' },
      { id: 'c', text: 'Use the phone number included in the message.', correct: false, explanation: 'A fraudulent message may provide a number controlled by the sender.' },
    ] },
    { id: 'everyday-03-q3', question: 'What can a real but compromised mailbox be used for?', options: [
      { id: 'a', text: 'Sending convincing messages in existing conversations.', correct: true, explanation: 'Someone with access may read prior messages and imitate their owner.' },
      { id: 'b', text: 'Proving every request is legitimate.', correct: false, explanation: 'A genuine account can be used by someone other than its owner.' },
      { id: 'c', text: 'Automatically authorising payment changes.', correct: false, explanation: 'Payment changes still need independent approval.' },
    ] },
  ],
  summaryPoints: ['Pressure can use authority, fear, urgency or curiosity.', 'A trusted name or conversation can be misused.', 'Confirm unusual payments and sensitive requests through a known channel.'],
  references: [
    { title: 'How to spot a scam', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/phishing-scams/spot-scams' },
    { title: 'Recognize and report phishing', publisher: 'CISA', url: 'https://www.cisa.gov/audiences/individuals-and-families/recognize-and-report-phishing' },
  ],
  analyserLinks: [{ label: 'Compare invoice identities', description: 'Look at the sender and reply address in a fictional example.', section: 'identity', sampleId: 'reply-to-mismatch' }],
}

export default chapter
