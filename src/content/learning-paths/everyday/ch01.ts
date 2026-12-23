import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'everyday-ch01', pathId: 'everyday', number: 1,
  title: 'Understanding Email',
  summary: 'Learn how messages reach a mailbox and what an email address can—and cannot—tell you.',
  audience: 'Anyone who uses email; no security experience needed.', difficulty: 'beginner', estimatedMinutes: 12,
  introduction: [
    'Email lets people exchange messages over the internet. It is useful for family, shopping, work and account recovery, but a message can claim to be from someone it is not.',
    'You do not need to be a technical expert to use email safely. Knowing a few parts of an address and how a message reaches you makes it easier to pause and check an unexpected request.',
  ],
  objectives: ['Describe the roles of a mailbox, provider, client and server.', 'Identify the parts of an email address and compare domains.', 'Explain why a sender name or address alone does not establish trust.'],
  prerequisites: ['None. This chapter is a starting point.'],
  sections: [
    { id: 'journey', title: 'How an email gets to you', level: 'core', blocks: [
      { type: 'paragraph', text: 'You write a message in an email app or website, often called an **email client**. Your mail provider operates computers called **servers** that accept and transfer messages. The recipient’s provider stores the message in their **mailbox**, where their app or website can show it.' },
      { type: 'diagram', title: 'A simplified email journey', description: 'A message usually passes between mail services before the recipient reads it. There may be additional steps or services.', steps: [
        { label: 'Write and send', detail: 'The sender uses an email app or website.' }, { label: 'Mail services transfer it', detail: 'Servers handle delivery between providers.' }, { label: 'Mailbox receives it', detail: 'The recipient opens it using their own app or website.' },
      ] },
      { type: 'paragraph', text: 'A provider supplies the service; a mailbox is the place where messages for an account are stored. A client is the tool you use to read or send them. You can often use different clients with the same mailbox.' },
    ] },
    { id: 'address', title: 'Reading an email address', level: 'core', blocks: [
      { type: 'example', title: 'A fictional address', text: 'In `maya@example.com`, `maya` is the part before the @ sign and `example.com` is the domain after it. The domain helps mail systems find the destination service. This address is only an example.', code: 'Maya Chen <maya@example.com>' },
      { type: 'paragraph', text: 'The display name, here “Maya Chen”, is a label and can be set by the sender. Expand the sender details in your mail app to see the full address. Compare the entire domain with the one you independently know; a familiar word in a longer or slightly different domain is not enough.' },
      { type: 'callout', tone: 'warning', text: 'A familiar address is not proof: an address can be forged or a real account can be taken over. A different address can also have an innocent explanation. Verify an unexpected sensitive request separately.' },
    ] },
    { id: 'message', title: 'What you see in a message', level: 'core', blocks: [
      { type: 'paragraph', text: 'The subject summarises a message; the body contains its text, pictures or links; and an attachment is a file sent with it. The From field presents a sender. Some messages also specify a different reply address, called Reply-To.' },
      { type: 'paragraph', text: 'A different reply address can be normal for a support team, but it is worth checking when the message asks for money or private information. Do not reply to a suspicious message to check whether it is genuine: use a known contact method instead.' },
    ] },
    { id: 'more-detail', title: 'A closer look at delivery', level: 'advanced', blocks: [
      { type: 'paragraph', text: 'Servers commonly use a set of delivery rules called SMTP to transfer mail. Message fields such as From and Subject form part of the message headers. These details can help an investigator, but no single header proves that the request is safe.' },
    ] },
  ],
  keyTerms: [
    { term: 'Mailbox', definition: 'The place where a provider stores messages for an account.' },
    { term: 'Domain', definition: 'The name after @ in an email address, such as example.com.' },
    { term: 'Email client', definition: 'An app or website used to read and send email.' },
    { term: 'Server', definition: 'A computer or service that helps store or transfer messages.' },
    { term: 'Reply-To', definition: 'An address a message suggests using for replies.', glossaryId: 'reply-to' },
  ],
  misconceptions: [
    { misconception: 'A familiar display name proves who wrote the message.', correction: 'Display names can be chosen by the sender; check unexpected requests separately.' },
    { misconception: 'A matching address means a message is always safe.', correction: 'Addresses can be forged and real accounts can be misused.' },
    { misconception: 'A different reply address always means fraud.', correction: 'Some organisations use separate reply services. Consider the request and verify it.' },
  ],
  exercise: {
    title: 'Compare the sender and reply address',
    scenario: 'In the fictional invoice sample, the sender is accounts@example.org and replies go to support@example.net.',
    tasks: ['Identify the two domains.', 'Decide what you would do before responding to an unexpected payment request.'],
    solution: ['The sender domain is example.org; the reply domain is example.net.', 'The difference merits checking but does not prove fraud. Contact the supplier using a number already on file.'],
    analyserLink: { label: 'Invoice sender and reply address', description: 'Compare the two identities in a fictional message.', section: 'identity', sampleId: 'reply-to-mismatch' },
  },
  quiz: [
    { id: 'everyday-01-q1', question: 'In maya@example.com, what is example.com?', options: [
      { id: 'a', text: 'The domain.', correct: true, explanation: 'The domain is the part after the @ sign.' },
      { id: 'b', text: 'The display name.', correct: false, explanation: 'A display name is a separate label shown alongside an address.' },
      { id: 'c', text: 'The message subject.', correct: false, explanation: 'The subject is a separate field describing the message.' },
    ] },
    { id: 'everyday-01-q2', question: 'What does an email client do?', options: [
      { id: 'a', text: 'Lets you read and send messages.', correct: true, explanation: 'An app or website can act as your email client.' },
      { id: 'b', text: 'Guarantees every sender is genuine.', correct: false, explanation: 'An email client cannot guarantee the identity or intentions of every sender.' },
      { id: 'c', text: 'Replaces every mail server.', correct: false, explanation: 'Mail services still store or transfer messages using servers.' },
    ] },
    { id: 'everyday-01-q3', question: 'A known contact asks unexpectedly for money. What is safest?', options: [
      { id: 'a', text: 'Confirm using a contact method you already trust.', correct: true, explanation: 'A separate known channel helps you verify the request.' },
      { id: 'b', text: 'Pay because the display name looks familiar.', correct: false, explanation: 'A display name can be copied and is not proof of identity.' },
      { id: 'c', text: 'Reply to ask if the sender is a criminal.', correct: false, explanation: 'A dishonest sender can simply claim to be genuine.' },
    ] },
  ],
  summaryPoints: ['Clients display messages; mail services transfer and store them.', 'Check the full address and domain, not only the display name.', 'Independently verify sensitive requests, even from familiar addresses.'],
  references: [
    { title: 'Internet Message Format', publisher: 'RFC Editor', url: 'https://www.rfc-editor.org/rfc/rfc5322.html', note: 'Technical background on message fields.' },
    { title: 'How to spot a scam', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/phishing-scams/spot-scams' },
  ],
  analyserLinks: [{ label: 'Compare sender and reply address', description: 'Explore a fictional invoice message.', section: 'identity', sampleId: 'reply-to-mismatch' }],
}

export default chapter
