import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'everyday-ch02', pathId: 'everyday', number: 2,
  title: 'Recognising Phishing', summary: 'Spot common deceptive requests without relying on a single warning sign.',
  audience: 'Anyone who uses email; no security experience needed.', difficulty: 'beginner', estimatedMinutes: 12,
  introduction: [
    'A phishing message tries to trick you into doing something that helps someone else, such as revealing a password, paying a fake bill or opening a harmful file.',
    'Good spelling, a familiar logo or a message that seems personally relevant does not make it safe. Phishing can happen to anyone; the useful response is to pause and check.',
  ],
  objectives: ['Recognise common phishing stories and requests.', 'Identify pressure and impersonation as reasons to pause.', 'Choose an independent way to check a suspicious request.'],
  prerequisites: ['Understanding Email is helpful but not required.'],
  sections: [
    { id: 'how-it-works', title: 'The story and the request', level: 'core', blocks: [
      { type: 'paragraph', text: 'A scammer may impersonate a bank, delivery company, colleague or friend. The story is designed to make a request seem normal: “fix a delivery”, “review your account”, or “pay an overdue invoice”. The real goal may be to steal your sign-in details, payment information or money.' },
      { type: 'diagram', title: 'A common phishing pattern', description: 'The details vary, but a request often follows a believable story and pressure to act.', steps: [
        { label: 'A familiar identity', detail: 'The message claims to be from a person or service you trust.' }, { label: 'A problem or opportunity', detail: 'It says a parcel, account or payment needs attention.' }, { label: 'A pressured action', detail: 'It asks you to sign in, share information, open a file or pay.' },
      ] },
      { type: 'callout', tone: 'tip', text: 'A real organisation may also send an urgent notice. The safe response is not to ignore every notice, but to check it through an app, website or phone number you already trust.' },
    ] },
    { id: 'stories', title: 'Stories you may encounter', level: 'core', blocks: [
      { type: 'list', items: [
        '**Delivery:** a small fee is supposedly needed to release a parcel. Check your order through the retailer or delivery app you normally use.',
        '**Invoice:** an unexpected bill or changed payment details demand immediate payment. Check with the supplier using an existing contact.',
        '**Account alert:** a warning says your mailbox or bank account will close unless you sign in. Open the service independently rather than using the message link.',
        '**Friend or colleague:** someone asks for gift cards or a secret payment. Call them on a number already known to you.',
      ] },
      { type: 'example', title: 'Fictional account alert', text: 'A message claiming to be from Fictional Bank says “Review your account now”. Its reply address is on a different domain. Neither detail proves fraud, but together with an unexpected request they justify checking directly with the bank.', code: 'From: Fictional Bank <security@example.com>\nReply-To: help@example.net\nSubject: Review your account' },
    ] },
    { id: 'signals', title: 'Look at the whole request', level: 'core', blocks: [
      { type: 'paragraph', text: 'Warning signs include pressure to act immediately, threats, unexpected requests for passwords or payment, and sender addresses or destinations that do not match what you know. Scammers may also use accurate names and polished language.' },
      { type: 'paragraph', text: 'A warning sign is a reason to check, not a verdict. Some legitimate messages use outside services or contain mistakes. A genuine account may also be taken over. Do not enter a password or one-time code through a link in an unexpected email; visit the service separately.' },
    ] },
    { id: 'more-detail', title: 'Why password theft matters', level: 'advanced', blocks: [
      { type: 'paragraph', text: 'A fake sign-in page can look like a real service. If you type your password, the person controlling that page can capture it. Some scams also ask for a temporary sign-in code or approval. Never share a code or approve a sign-in you did not initiate.' },
    ] },
  ],
  keyTerms: [
    { term: 'Phishing', definition: 'A deceptive message or call that tries to make you share information or take an unwanted action.', glossaryId: 'phishing' },
    { term: 'Impersonation', definition: 'Pretending to be another person or organisation.' },
    { term: 'Credential', definition: 'Information used to sign in, such as a password.' },
    { term: 'Warning sign', definition: 'A detail worth checking; not proof by itself.' },
    { term: 'Independent check', definition: 'Checking through contact details you trust rather than those in the message.' },
  ],
  misconceptions: [
    { misconception: 'Phishing always has poor spelling.', correction: 'Messages can be polished and still deceptive.' },
    { misconception: 'An urgent message must be acted on through its link.', correction: 'Use a trusted app or known contact to check the issue promptly.' },
    { misconception: 'Only strangers send phishing.', correction: 'A familiar account can be forged or taken over.' },
  ],
  exercise: {
    title: 'Check an account notice',
    scenario: 'You receive the fictional bank sample. It asks you to review your account and uses a different reply domain.',
    tasks: ['Name two details you would check.', 'Explain how you can find out whether there is an account problem.'],
    solution: ['Consider whether you expected the notice and why the sender and reply domains differ. Neither proves fraud.', 'Open the bank app yourself or call the known number on your card; do not use contact details from the suspicious message.'],
    analyserLink: { label: 'Fictional bank notice', description: 'Compare the displayed and reply addresses.', section: 'identity', sampleId: 'spoofed-bank' },
  },
  quiz: [
    { id: 'everyday-02-q1', question: 'Which request deserves particular care?', options: [
      { id: 'a', text: 'An unexpected request for a sign-in code.', correct: true, explanation: 'A code can help someone access your account; never share it on request.' },
      { id: 'b', text: 'A message with a subject line.', correct: false, explanation: 'A subject line is normal and does not by itself indicate phishing.' },
      { id: 'c', text: 'A message sent during the day.', correct: false, explanation: 'The time alone does not establish whether a message is suspicious.' },
    ] },
    { id: 'everyday-02-q2', question: 'How should you check an unexpected delivery fee?', options: [
      { id: 'a', text: 'Open your usual retailer or delivery app independently.', correct: true, explanation: 'A known app provides a separate route to check the order.' },
      { id: 'b', text: 'Use the payment link in the message immediately.', correct: false, explanation: 'A suspicious link could lead to a fake payment page.' },
      { id: 'c', text: 'Send your card number in a reply.', correct: false, explanation: 'A reply may send sensitive information to a scammer.' },
    ] },
    { id: 'everyday-02-q3', question: 'What does a polished logo prove?', options: [
      { id: 'a', text: 'Nothing by itself about who sent the message.', correct: true, explanation: 'Logos and professional layouts can be copied.' },
      { id: 'b', text: 'The message was approved by the organisation.', correct: false, explanation: 'A copied logo is not evidence of approval.' },
      { id: 'c', text: 'The links are safe to open.', correct: false, explanation: 'Appearance does not establish where a link leads.' },
    ] },
  ],
  summaryPoints: ['Phishing uses a believable story to prompt an unwanted action.', 'Consider pressure, requests and address details together; no single sign is conclusive.', 'Check through a trusted channel rather than the message.'],
  references: [
    { title: 'How to spot a scam', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/phishing-scams/spot-scams' },
    { title: 'Recognize and report phishing', publisher: 'CISA', url: 'https://www.cisa.gov/audiences/individuals-and-families/recognize-and-report-phishing' },
  ],
  analyserLinks: [{ label: 'Explore the bank sample', description: 'Examine the fictional sender and reply address.', section: 'identity', sampleId: 'spoofed-bank' }],
}

export default chapter
