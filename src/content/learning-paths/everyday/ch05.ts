import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'everyday-ch05', pathId: 'everyday', number: 5,
  title: 'Protecting Your Email Account', summary: 'Use strong sign-in, recovery options and device security to protect your mailbox.',
  audience: 'Anyone who uses email; no security experience needed.', difficulty: 'beginner', estimatedMinutes: 14,
  introduction: [
    'Your email account often holds personal messages and can be used to reset passwords for other services. Protecting it helps protect more than your inbox.',
    'You can start with one improvement at a time: use a strong unique password or passkey, add an extra sign-in step where supported, and check your recovery details.',
  ],
  objectives: ['Choose a unique password and understand password managers.', 'Explain extra sign-in checks and passkeys.', 'Protect recovery methods and respond safely to sign-in alerts.'],
  prerequisites: ['Familiarity with signing in to an email account.'],
  sections: [
    { id: 'passwords', title: 'Make your sign-in harder to misuse', level: 'core', blocks: [
      { type: 'paragraph', text: 'Use a long, unique password for your email account. Unique means not used for any other account. A password manager can create and remember different strong passwords for you; protect the manager itself with a strong main password and its available security options.' },
      { type: 'paragraph', text: 'If you make a password yourself, a long phrase made of unrelated words can be easier to remember. Do not copy examples from a lesson as your actual password. Avoid names, birthdays and reused passwords. CISA recommends at least 16 characters for passwords where the service permits them.' },
    ] },
    { id: 'extra', title: 'Add another sign-in check', level: 'core', blocks: [
      { type: 'paragraph', text: '**Multi-factor authentication**, also called two-step verification, adds another check to a password, such as a code from an app or a security key. It makes a stolen password less useful, but a criminal may still trick someone into sharing a code or approving a prompt. Never share codes or approve a request you did not start.' },
      { type: 'paragraph', text: 'A **passkey** is another way to sign in, often using the fingerprint, face recognition or PIN you already use to unlock your device. Passkeys are designed to resist phishing. Set them up through your provider’s real settings when available, and understand how your chosen device or password manager backs them up and helps you recover access.' },
      { type: 'diagram', title: 'Strengthen your email account', description: 'These layers work together; exact settings vary by provider.', steps: [
        { label: 'Use a passkey or unique password', detail: 'Start from your provider’s app or a known website.' }, { label: 'Add extra verification', detail: 'Turn on the strongest suitable option available, especially if a password remains enabled.' }, { label: 'Protect recovery', detail: 'Keep recovery methods current and securely store any recovery codes.' },
      ] },
    ] },
    { id: 'recovery', title: 'Recovery, alerts and devices', level: 'core', blocks: [
      { type: 'paragraph', text: 'Your provider may use a recovery email address, phone number or backup codes if you lose access. Keep those methods current and protected. Store recovery codes somewhere safe and private, not in an inbox you may be locked out of. Never send a code to someone who asks for it.' },
      { type: 'example', title: 'Fictional sign-in alert', text: 'You receive a message saying someone signed in from an unfamiliar device. Do not use its button. Open your email provider’s app yourself, check recent activity and secure the account if the activity is not yours.' },
      { type: 'paragraph', text: 'Keep your phone, computer, browser and apps updated; turn on automatic updates where practical. Use a screen lock and do not install unexpected software requested by an email. On a shared device, sign out when finished.' },
    ] },
    { id: 'more-detail', title: 'Choosing a second factor', level: 'advanced', blocks: [
      { type: 'paragraph', text: 'Different options offer different protection. A properly configured passkey or security key can resist fake sign-in sites better than a code typed into a page. An authenticator app or text message can still add protection where stronger options are unavailable. Follow the provider’s instructions and keep recovery options safe.' },
    ] },
  ],
  keyTerms: [
    { term: 'Unique password', definition: 'A password used for only one account.' },
    { term: 'Password manager', definition: 'A tool that stores and can create sign-in details.' },
    { term: 'Multi-factor authentication', definition: 'An additional sign-in check beyond a password.' },
    { term: 'Passkey', definition: 'A passwordless sign-in method often unlocked with your device PIN or biometrics.' },
    { term: 'Recovery method', definition: 'A protected way to regain access if you cannot sign in normally.' },
  ],
  misconceptions: [
    { misconception: 'An extra sign-in step makes every message safe.', correction: 'You can still be tricked into approving a request or sharing information.' },
    { misconception: 'The same strong password is safe everywhere.', correction: 'If one service loses it, other accounts using it can also be at risk.' },
    { misconception: 'An alert must be genuine because it mentions my account.', correction: 'Scammers can imitate alerts; check through the service independently.' },
  ],
  exercise: {
    title: 'Plan an account check-up',
    scenario: 'A fictional person reuses their email password, has an old recovery number and receives an unexpected sign-in alert.',
    tasks: ['List three improvements they can make.', 'Explain how they should check the alert without using its link.'],
    solution: ['Set a unique strong password or passkey; enable a suitable extra sign-in check; update and protect the recovery number and codes. Keep devices updated too.', 'Open the provider’s known app or website directly and review recent activity; follow its recovery process if the sign-in was not theirs.'],
  },
  quiz: [
    { id: 'everyday-05-q1', question: 'Why use a unique email password?', options: [
      { id: 'a', text: 'A password exposed elsewhere cannot be reused for this account.', correct: true, explanation: 'Different passwords prevent one exposed password from directly unlocking other accounts.' },
      { id: 'b', text: 'It guarantees no phishing message will arrive.', correct: false, explanation: 'Password choice does not prevent all deceptive messages.' },
      { id: 'c', text: 'It makes recovery details unnecessary.', correct: false, explanation: 'Protected recovery methods remain important if you lose access.' },
    ] },
    { id: 'everyday-05-q2', question: 'What should you do with a sign-in code requested in an email?', options: [
      { id: 'a', text: 'Keep it private and check the account independently.', correct: true, explanation: 'A code can be used to access your account and should not be shared.' },
      { id: 'b', text: 'Reply with it if the message looks official.', correct: false, explanation: 'A convincing appearance does not make it safe to share a code.' },
      { id: 'c', text: 'Post it publicly so others can check it.', correct: false, explanation: 'Publishing a code exposes it to anyone who can use it.' },
    ] },
    { id: 'everyday-05-q3', question: 'What is a passkey?', options: [
      { id: 'a', text: 'A phishing-resistant way to sign in, often unlocked on your device.', correct: true, explanation: 'Passkeys use your device or credential manager to authenticate without typing a password.' },
      { id: 'b', text: 'A password you email to your provider.', correct: false, explanation: 'Passkeys do not require emailing a password to anyone.' },
      { id: 'c', text: 'A promise that account recovery will never be needed.', correct: false, explanation: 'You still need to plan how to recover access if devices are lost.' },
    ] },
  ],
  summaryPoints: ['Protect email with a passkey or a strong unique password and extra verification.', 'Keep recovery methods and codes current and private.', 'Check unexpected sign-in alerts directly; keep devices updated.'],
  references: [
    { title: 'Use strong passwords', publisher: 'CISA', url: 'https://www.cisa.gov/audiences/individuals-and-families/use-strong-passwords' },
    { title: 'Passkeys: what you need to know', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/passkeys' },
    { title: 'Top tips for staying secure online', publisher: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/top-tips-for-staying-secure-online' },
  ],
  analyserLinks: [{ label: 'Examine a fictional account alert', description: 'Compare sender and reply details; check real alerts independently.', section: 'identity', sampleId: 'spoofed-bank' }],
}

export default chapter
