import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'everyday-ch04', pathId: 'everyday', number: 4,
  title: 'Safe Links and Attachments', summary: 'Understand where links can lead and handle unexpected files with care.',
  audience: 'Anyone who uses email; no security experience needed.', difficulty: 'beginner', estimatedMinutes: 14,
  introduction: [
    'A link may show reassuring words while leading somewhere else. An attachment may be a harmless document, but an unexpected file can also ask you to run harmful instructions.',
    'The safest way to respond to an unexpected request is usually to open a service yourself, rather than testing a link or file from the message.',
  ],
  objectives: ['Distinguish a link’s displayed label from its destination.', 'Recognise limitations of checking addresses and shortened links.', 'Handle unexpected files and requests to enable macros safely.'],
  prerequisites: ['Understanding Email is helpful but not required.'],
  sections: [
    { id: 'links', title: 'A label is not a destination', level: 'core', blocks: [
      { type: 'paragraph', text: 'A hyperlink is a selectable piece of text, button or image that leads to an address, also called a URL. Its label can say “Open your account” even if its destination is unrelated. Do not select a suspicious link just to see where it goes.' },
      { type: 'example', title: 'Fictional link label', text: 'A button labelled “Open Cedar account” could lead to the address shown below. The destination is a separate piece of information from the label. This reserved example is not a real service.', code: 'Label: Open Cedar account\nDestination: https://example.net/sign-in' },
      { type: 'paragraph', text: 'On many computers, hovering over a link without clicking shows its destination; some phones offer a preview when you press and hold, but behaviour varies and an accidental tap can open it. If unsure, avoid interacting and use a known app or a saved bookmark instead.' },
    ] },
    { id: 'addresses', title: 'Read cautiously, then verify separately', level: 'core', blocks: [
      { type: 'paragraph', text: 'A web address has a website name, or domain, before the next slash. In `https://example.net/account`, the domain is `example.net`; `/account` is a path on that site. A name buried later in a path does not identify the website. Some addresses contain misleading extra words, spelling changes or lookalike characters.' },
      { type: 'paragraph', text: 'A short link hides its final destination behind another address and may redirect more than once. Do not use a third-party expander for a private or sensitive link: it can disclose that link. A QR code can also contain a destination you cannot easily inspect. Treat both as unverified when unexpected.' },
      { type: 'callout', tone: 'warning', text: 'The padlock or HTTPS means a connection is encrypted; it does not prove a site is honest. Even a familiar-looking domain is not a substitute for opening a trusted service independently.' },
    ] },
    { id: 'attachments', title: 'Unexpected attachments', level: 'core', blocks: [
      { type: 'paragraph', text: 'An attachment is a file sent with a message. If you did not expect it, contact the sender using a known method before opening it—even when the name looks familiar. File names and icons can be misleading, and your device may hide the file extension, the suffix that suggests a file type.' },
      { type: 'paragraph', text: 'Be especially cautious of files that ask you to run a program or enable **macros**, which are instructions embedded in some documents. Do not enable macros or bypass a security warning to view an unexpected file. Ask the sender or your IT team to provide a safe alternative through an established channel.' },
      { type: 'diagram', title: 'Handling an unexpected file', description: 'Confirm the request before interacting with the attachment.', steps: [
        { label: 'Leave it closed', detail: 'Do not run the file or enable document instructions.' }, { label: 'Contact separately', detail: 'Use an established number or conversation, not contact details in the message.' }, { label: 'Follow a safe process', detail: 'Use your organisation’s reporting procedure or ask for an expected alternative.' },
      ] },
    ] },
    { id: 'more-detail', title: 'Why a preview is not a guarantee', level: 'advanced', blocks: [
      { type: 'paragraph', text: 'A displayed destination may redirect after selection, and long or unusual addresses can be hard to interpret. Link checks can help you notice mismatches but cannot prove a website is safe. Similarly, familiar file types can contain harmful material, so context matters more than a single extension.' },
    ] },
  ],
  keyTerms: [
    { term: 'Hyperlink', definition: 'Text, a button or an image that leads to another location.' },
    { term: 'URL', definition: 'A web address describing where a link points.' },
    { term: 'Domain', definition: 'The website name in an address, such as example.net.' },
    { term: 'Attachment', definition: 'A file sent with an email.' },
    { term: 'Macro', definition: 'A set of instructions that can be embedded in a document.' },
  ],
  misconceptions: [
    { misconception: 'A link goes wherever its visible label says.', correction: 'The link destination can differ from its label.' },
    { misconception: 'A padlock means a website is trustworthy.', correction: 'It indicates an encrypted connection, not the operator’s honesty.' },
    { misconception: 'A familiar file type is always safe.', correction: 'Files and accounts can be misused; verify unexpected attachments.' },
  ],
  exercise: {
    title: 'Decide how to open a document',
    scenario: 'A fictional colleague sends an unexpected document and says you must enable macros to read it. The message has a familiar display name.',
    tasks: ['Describe what you would not do immediately.', 'Explain how you would check the request and obtain the document safely.'],
    solution: ['Do not open or run the unexpected file, enable macros, or rely on the display name.', 'Call the colleague on a known number or use an established work channel. Follow your IT policy and ask for an expected alternative if needed.'],
  },
  quiz: [
    { id: 'everyday-04-q1', question: 'What does the text on a link guarantee?', options: [
      { id: 'a', text: 'It does not guarantee the destination.', correct: true, explanation: 'The label and the address behind it can be different.' },
      { id: 'b', text: 'It guarantees the named organisation owns the site.', correct: false, explanation: 'Anyone creating a link can choose its visible text.' },
      { id: 'c', text: 'It guarantees the site is safe if a logo is present.', correct: false, explanation: 'A copied logo does not verify a destination.' },
    ] },
    { id: 'everyday-04-q2', question: 'What should you do with an unexpected document asking to enable macros?', options: [
      { id: 'a', text: 'Leave it closed and verify the request separately.', correct: true, explanation: 'A known contact can confirm whether the file was expected.' },
      { id: 'b', text: 'Enable macros to see what the document says.', correct: false, explanation: 'Macros are instructions and enabling them can be unsafe.' },
      { id: 'c', text: 'Ignore all warnings if the sender name is familiar.', correct: false, explanation: 'A familiar name can be copied or an account misused.' },
    ] },
    { id: 'everyday-04-q3', question: 'What does a shortened link tell you about its final destination?', options: [
      { id: 'a', text: 'It can hide where the link ultimately leads.', correct: true, explanation: 'Short links can redirect, so the visible address may not be the destination.' },
      { id: 'b', text: 'The final destination is definitely safe.', correct: false, explanation: 'A short address does not establish the safety of a site.' },
      { id: 'c', text: 'It cannot lead to another website.', correct: false, explanation: 'Redirecting to another address is the purpose of many shortened links.' },
    ] },
  ],
  summaryPoints: ['Link labels and destinations can differ; a preview is not a guarantee.', 'Open services through a known app or bookmark instead of a suspicious link.', 'Verify unexpected files and never enable macros just because a message asks.'],
  references: [
    { title: 'Recognize and report phishing', publisher: 'CISA', url: 'https://www.cisa.gov/audiences/individuals-and-families/recognize-and-report-phishing' },
    { title: 'How to spot a scam', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/phishing-scams/spot-scams' },
  ],
  analyserLinks: [{ label: 'Inspect an example message', description: 'The analyser lists extracted URLs without opening them; this invoice sample contains no link.', section: 'urls', sampleId: 'reply-to-mismatch' }],
}

export default chapter
