import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'everyday-ch08', pathId: 'everyday', number: 8,
  title: 'What to Do If You Have Been Phished', summary: 'Take practical steps to limit harm, regain access and seek help without blame.',
  audience: 'Anyone who uses email; no security experience needed.', difficulty: 'beginner', estimatedMinutes: 15,
  introduction: [
    'If you clicked, shared information or sent money, you are not alone. Scams are designed to be convincing. Taking action quickly can limit harm, although no single step guarantees recovery.',
    'What to do depends on what happened. If money or payment details are at risk, contact your bank immediately using a known number. For a work account or device, notify your IT or security team promptly and follow its instructions.',
  ],
  objectives: ['Identify urgent actions for money, accounts and devices.', 'Secure accounts using a trusted device and protect recovery methods.', 'Report the incident, preserve evidence and monitor for further misuse.'],
  prerequisites: ['No technical knowledge is required.'],
  sections: [
    { id: 'urgent', title: 'Start with the immediate risk', level: 'core', blocks: [
      { type: 'list', items: [
        '**Money or payment details:** contact your bank or payment provider immediately using the number on your card, statement or established app. Explain what you shared or paid and follow its fraud instructions.',
        '**Work account or device:** tell your IT or security team promptly. Follow its instructions before making changes that might interfere with an investigation.',
        '**Password or sign-in code:** use a trusted device and the provider’s genuine app or website to secure the account; if locked out, use its official recovery process.',
        '**Downloaded or installed software:** stop using the affected device for sensitive activities. On a work device ask IT for help; on a personal device use trusted security software and seek qualified help if needed.',
      ] },
      { type: 'callout', tone: 'warning', text: 'If you gave remote access to someone, end the remote session if you can and seek trusted technical help. Use a different trusted device for account recovery. Do not call numbers supplied by the suspicious message.' },
    ] },
    { id: 'account', title: 'Secure your accounts', level: 'core', blocks: [
      { type: 'diagram', title: 'A recovery sequence', description: 'Provider instructions and workplace policy take priority; act on financial risk immediately rather than waiting for these steps.', steps: [
        { label: 'Use a trusted device', detail: 'Open the provider directly, not through the suspicious message.' }, { label: 'Regain and protect access', detail: 'Change the exposed password to a unique one, or use the official account recovery process.' }, { label: 'Review access and recovery', detail: 'Sign out other sessions where appropriate; check recovery details, security methods and mail forwarding.' }, { label: 'Protect related accounts', detail: 'Change any reused password and enable strong sign-in options.' },
      ] },
      { type: 'paragraph', text: 'Check the account’s recovery email, phone number and security methods for changes you do not recognise. Review mailbox forwarding rules and filters: an unwanted rule might send copies elsewhere or hide messages. Remove changes you did not authorise using the provider’s instructions; ask its support or your IT team if unsure.' },
      { type: 'paragraph', text: 'Change exposed passwords on any other accounts where you reused them. Enable multi-factor authentication or a passkey where supported. Use the provider’s option to sign out other devices or sessions where appropriate; this may also sign you out, so keep recovery options available.' },
    ] },
    { id: 'afterwards', title: 'Report, preserve and monitor', level: 'core', blocks: [
      { type: 'example', title: 'Fictional payment incident', text: 'After paying a fake invoice, a person immediately calls their bank using the number on their card, then reports the message and follows local fraud-reporting guidance. They keep the message and payment details privately for the bank and investigators.' },
      { type: 'paragraph', text: 'Tell affected organisations what happened. Report financial fraud to the relevant authority in your country as well as your bank; reporting routes differ by location. If personal identity information was exposed, ask the relevant organisations what additional steps are appropriate.' },
      { type: 'paragraph', text: 'Keep the original message, relevant payment records and a brief timeline where safe and permitted. Do not share passwords or sign-in codes as evidence. Monitor account activity and statements, and tell contacts if your account sent messages they should ignore. Be cautious of follow-up messages promising to recover money for a fee: verify any assistance independently.' },
    ] },
    { id: 'more-detail', title: 'Not every interaction has the same impact', level: 'advanced', blocks: [
      { type: 'paragraph', text: 'Opening a link is not the same as entering a password or installing software, but it can still expose you to risk. Note exactly what happened: which information was entered, whether a file ran and whether a payment was made. This helps the bank, provider or IT team give appropriate advice.' },
    ] },
  ],
  keyTerms: [
    { term: 'Trusted device', definition: 'A device you believe is secure and can use for account recovery.' },
    { term: 'Session', definition: 'An active signed-in connection to an account on a device or app.' },
    { term: 'Recovery method', definition: 'A way to regain account access, such as a protected phone number or backup code.' },
    { term: 'Forwarding rule', definition: 'A mailbox setting that can automatically send messages elsewhere.' },
    { term: 'Fraud report', definition: 'A report to an appropriate bank or authority about suspected deception involving money or identity.' },
  ],
  misconceptions: [
    { misconception: 'It is too late to do anything after sharing information.', correction: 'Prompt contact with your bank or provider and account recovery can limit harm.' },
    { misconception: 'Changing a password always signs out every other device.', correction: 'Providers differ; check for an option to end other sessions.' },
    { misconception: 'A scam victim should keep it secret.', correction: 'Tell the bank, provider, IT team or trusted support promptly so they can help.' },
  ],
  exercise: {
    title: 'Prioritise the response',
    scenario: 'A fictional person entered their email password on a suspicious page and paid an unexpected invoice. They reused the password elsewhere.',
    tasks: ['Identify the most urgent contact for the payment.', 'Describe account and device recovery steps.', 'Explain what evidence to keep and what to monitor.'],
    solution: ['Call the bank immediately using a known number and follow its fraud instructions; do not wait for account recovery.', 'From a trusted device, use the email provider’s official recovery process, change the password and reused passwords, review forwarding and recovery details, enable strong sign-in and end other sessions as appropriate. Notify IT if work is involved.', 'Keep the original message, payment records and a timeline privately for authorised recipients. Monitor accounts and statements and report fraud through the appropriate local route.'],
  },
  quiz: [
    { id: 'everyday-08-q1', question: 'You sent money to a suspected scammer. What is the priority?', options: [
      { id: 'a', text: 'Contact your bank immediately using a known number.', correct: true, explanation: 'Your bank can advise on urgent steps to limit financial harm.' },
      { id: 'b', text: 'Wait several days to see whether the money returns.', correct: false, explanation: 'Waiting can reduce the time available for the bank to help.' },
      { id: 'c', text: 'Ask the sender to return the money using the same email.', correct: false, explanation: 'The sender may be the scammer; contact the bank independently.' },
    ] },
    { id: 'everyday-08-q2', question: 'A password was entered on a fake page. What should you do?', options: [
      { id: 'a', text: 'Use a trusted device to secure that account and any account reusing it.', correct: true, explanation: 'Changing reused passwords limits where the exposed password can be used.' },
      { id: 'b', text: 'Change only the email subject line.', correct: false, explanation: 'The message subject has no effect on a stolen password.' },
      { id: 'c', text: 'Email the password to the provider for checking.', correct: false, explanation: 'Passwords should not be sent in email or shared with support.' },
    ] },
    { id: 'everyday-08-q3', question: 'Why review mailbox forwarding rules after an account compromise?', options: [
      { id: 'a', text: 'An unwanted rule could send copies of messages elsewhere.', correct: true, explanation: 'A person with account access may have changed forwarding or filters.' },
      { id: 'b', text: 'It proves no other account was affected.', correct: false, explanation: 'A forwarding check alone cannot establish the safety of other accounts.' },
      { id: 'c', text: 'It automatically recovers every payment.', correct: false, explanation: 'Payment recovery requires contacting your bank and following its process.' },
    ] },
  ],
  summaryPoints: ['Contact your bank immediately if money or payment details are at risk; notify workplace IT when relevant.', 'Use a trusted device to secure accounts, recovery methods, forwarding rules and sessions.', 'Report, preserve evidence privately and monitor for further misuse; recovery is not guaranteed.'],
  references: [
    { title: 'If you have shared sensitive information', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/phishing-scams/what-to-do' },
    { title: 'Recovering a hacked account', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/guidance/recovering-a-hacked-account' },
  ],
  analyserLinks: [{ label: 'Review a fictional bank message', description: 'Explore an example safely in the analyser; contact your bank separately for a real incident.', section: 'identity', sampleId: 'spoofed-bank' }],
}

export default chapter
