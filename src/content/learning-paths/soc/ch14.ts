import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch14',
  pathId: 'soc',
  number: 14,
  title: 'Email Spoofing and Domain Impersonation',
  summary: 'Classify sender impersonation techniques – display-name spoofing, exact-domain spoofing, lookalike and cousin domains, homoglyphs and internationalised domain names, free-mail impersonation, Reply-To diversion and compromised accounts – and identify the evidence and controls relevant to each.',
  audience: 'SOC analysts who triage reported phishing and must explain precisely how a sender identity was faked.',
  difficulty: 'intermediate',
  estimatedMinutes: 35,
  introduction: [
    'Almost every phishing message pretends to come from someone the recipient trusts. The word “spoofing” is often used for all of these pretences, but the techniques differ enormously in how they work, which controls stop them and what evidence they leave. A message that forges `northwind-bank.example` exactly is a very different problem from one sent from `northwind-bank-secure.example`, and both differ again from a message genuinely sent from a compromised Northwind mailbox.',
    'Getting the classification right matters. It determines whether the fix belongs to your gateway, to the impersonated organisation’s DNS, to a domain registrar, or to the owner of a compromised account. It shapes what you tell users, and it determines which indicators you can usefully block.',
    'This chapter builds a taxonomy of sender impersonation, shows how each technique appears in the headers MailTrace displays, and maps the techniques to MITRE ATT&CK where the mapping is justified. As always, a technique mapping is a working hypothesis about behaviour, not attribution to any actor.',
  ],
  objectives: [
    'Distinguish display-name spoofing, exact-domain spoofing, lookalike domains and compromised accounts.',
    'Explain which impersonation types SPF, DKIM and DMARC can and cannot prevent.',
    'Recognise homoglyph and internationalised-domain lookalikes, including punycode `xn--` labels.',
    'Identify Reply-To and envelope diversion as part of an impersonation.',
    'Record impersonation findings with appropriate evidence and cautious ATT&CK mapping.',
  ],
  prerequisites: [
    'Path C chapter 11 (DMARC fundamentals and alignment).',
    'Path C chapter 12 (reading Authentication-Results).',
  ],
  sections: [
    {
      id: 'identities',
      title: 'Which identity is being faked?',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'A message carries several sender identities, and an impersonation may target any of them. Recall the identities from earlier chapters: the **display name** (free text shown by most clients), the **From address** and its domain (the RFC 5322 author, protected by DMARC), the **envelope sender** or MAIL FROM (checked by SPF, usually shown as Return-Path), the **DKIM signing domain** (`d=`), and the **Reply-To** address (where replies go). Users mostly see only the display name, and on mobile clients sometimes nothing else.',
        },
        {
          type: 'table',
          caption: 'Impersonation techniques and the controls that address them',
          headers: ['Technique', 'What is faked', 'Example From line', 'Stopped by DMARC enforcement?'],
          rows: [
            ['Display-name spoofing', 'Display name only', '`"Northwind Bank" <alerts@mail-notify.example>`', 'No – the actual domain is the attacker’s own'],
            ['Exact-domain spoofing', 'From domain itself', '`"Northwind Bank" <alerts@northwind-bank.example>`', 'Yes, if the domain publishes `p=quarantine` or `p=reject` and the receiver applies it'],
            ['Non-existent subdomain', 'A subdomain that does not exist', '`alerts@secure.northwind-bank.example`', 'Yes, if the organisational domain policy (or `np=`) is enforced'],
            ['Lookalike / cousin domain', 'A different, similar domain', '`alerts@northwind-bank-secure.example`', 'No – the attacker can authenticate their own domain'],
            ['Homoglyph / IDN lookalike', 'A domain using visually similar characters', '`alerts@xn--...` rendered as a near-identical name', 'No – it is a different domain'],
            ['Free-mail impersonation', 'Display name with a consumer mailbox', '`"Dana Reyes CEO" <dana.reyes.ceo@freemail.example>`', 'No – the free-mail provider’s domain authenticates'],
            ['Compromised account', 'Nothing – the account is genuine', '`dana.reyes@fabrikam.example` (really sent)', 'No – authentication passes legitimately'],
          ],
        },
        {
          type: 'paragraph',
          text: 'The table reveals the central lesson: DMARC is very effective against exact-domain spoofing and nothing else. As exact-domain spoofing of well-protected brands has become harder, attackers have moved to the techniques in the other rows. A DMARC `pass` therefore tells you which domain is accountable for the message; it says nothing about whether that domain is the one the recipient *thinks* it is.',
        },
      ],
    },
    {
      id: 'exact-domain',
      title: 'Display-name and exact-domain spoofing',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: '**Display-name spoofing** requires no technical skill at all. The attacker writes any name they like in the From field: `"IT Service Desk" <helpdesk7731@freemail.example>`. Many clients show only the name, particularly in notification previews. Detection relies on comparing the display name with the address: a display name that names your own organisation, an executive or a well-known brand while the address belongs to an unrelated domain is a strong signal. Some display names even include a fake address, such as `"alerts@northwind-bank.example" <x@mail-notify.example>`, hoping the client shows only the first part.',
        },
        {
          type: 'paragraph',
          text: '**Exact-domain spoofing** places the real domain in the From address. SMTP does not prevent this; only receiver-side checks do. If the domain owner publishes an enforcing DMARC policy and the receiver honours it, the message is quarantined or rejected. If the domain has no DMARC record, publishes `p=none`, or the receiver chooses not to apply the policy, the message may be delivered with only a `dmarc=fail` (or `dmarc=none`) result recorded.',
        },
        {
          type: 'example',
          title: 'Exact-domain spoofing that failed DMARC',
          text: 'The From domain is the bank’s real domain, but neither SPF nor DKIM produced an aligned pass. The receiver quarantined it in line with the published policy. Note that SPF passed – for the attacker’s own envelope domain.',
          code: [
            'Authentication-Results: mx1.contoso.example;',
            '    spf=pass smtp.mailfrom=bounce.mail-notify.example;',
            '    dkim=none;',
            '    dmarc=fail (p=reject) header.from=northwind-bank.example',
            'Return-Path: <bounce@bounce.mail-notify.example>',
            'From: "Northwind Bank Security" <security@northwind-bank.example>',
            'Reply-To: <verify@mail-notify.example>',
            'Subject: Unusual sign-in detected on your account',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Protecting non-existent and parked domains',
          text: 'Attackers also spoof subdomains that do not exist (`secure.northwind-bank.example`) and domains that send no mail at all. RFC 9989 provides `sp=` for subdomains and `np=` for non-existent subdomains, and organisations commonly publish `v=DMARC1; p=reject` together with `v=spf1 -all` on parked domains. When you see successful spoofing of your own organisation’s domains, check these records first.',
        },
        {
          type: 'paragraph',
          text: 'When a message exactly spoofs a domain you are responsible for and it was *delivered*, investigate why: missing DMARC enforcement, a receiver override (for example a gateway allow-list or a transport rule that bypasses filtering), or a third-party service sending legitimately on your behalf whose authentication is misconfigured. The last case is common and is not an attack at all.',
        },
      ],
    },
    {
      id: 'lookalikes',
      title: 'Lookalike, cousin and homoglyph domains',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'A **lookalike domain** is a separately registered domain chosen to be mistaken for a trusted one. Because the attacker controls it, they can publish SPF, sign with DKIM and even publish DMARC – the message passes every check. The deception is entirely visual. MITRE ATT&CK describes the acquisition of such domains as [T1583.001 Acquire Infrastructure: Domains](https://attack.mitre.org/techniques/T1583/001/).',
        },
        {
          type: 'table',
          caption: 'Common lookalike construction patterns (all examples fictional)',
          headers: ['Pattern', 'Legitimate', 'Lookalike'],
          rows: [
            ['Added word (cousin domain)', '`northwind-bank.example`', '`northwind-bank-secure.example`, `northwindbank-support.example`'],
            ['Typosquatting: omitted, doubled or swapped letters', '`fabrikam.example`', '`fabrikkam.example`, `fabirkam.example`'],
            ['Character substitution', '`contoso.example`', '`c0ntoso.example`; for `fabrikam.example`, `fabrikarn.example` (`rn` imitating `m`)'],
            ['Different top-level domain', '`fabrikam.example`', '`fabrikam.test`, `fabrikam.invalid` (fictional stand-ins for another TLD)'],
            ['Subdomain of attacker domain', '`northwind-bank.example`', '`northwind-bank.example.account-verify.example`'],
            ['Homoglyph (IDN)', '`contoso.example`', 'A name using a Cyrillic “о” – displayed similarly, encoded as `xn--` punycode'],
          ],
        },
        {
          type: 'subheading',
          text: 'Internationalised domain names and homoglyphs',
        },
        {
          type: 'paragraph',
          text: 'Internationalised domain names (IDNs) allow non-ASCII characters in domain names. In DNS they are stored as ASCII **A-labels** beginning `xn--`, produced by the punycode encoding defined for IDNA (RFC 5890 and related documents). Many scripts contain characters that look identical, or nearly so, to Latin letters: Cyrillic “а”, “е”, “о” and “р” are the classic examples. A domain that mixes scripts, or uses one script entirely to imitate a Latin brand, is called a **homoglyph** or **confusable** domain. Unicode Technical Standard #39 defines confusable detection and mixed-script restrictions that browsers and security tools use.',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'How MailTrace helps',
          text: 'MailTrace flags internationalised (punycode) hostnames in links and From domains that use mixed-script or confusable characters, and its guidance points you to the ASCII (`xn--`) form. When a domain begins `xn--` and resembles a brand you recognise, compare the decoded characters one by one rather than trusting how they render in your font.',
        },
        {
          type: 'paragraph',
          text: 'Lookalike checks are a comparison against *something*. For your own organisation, keep a list of your real domains and those of key suppliers and banks; many investigations hinge on knowing that `contoso-payroll.example` is genuine while `contoso-payrol.example` is not. Domain age, registration details and hosting can add context, but a newly registered domain is not proof of malice, and an old domain is not proof of legitimacy.',
        },
      ],
    },
    {
      id: 'reply-and-accounts',
      title: 'Reply-To diversion and compromised accounts',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Many impersonation messages, especially those aimed at starting a conversation rather than delivering a link, use the **Reply-To** field to send responses somewhere other than the apparent sender. The From address may be spoofed, a lookalike or even a genuine compromised mailbox; the Reply-To points to an attacker-controlled free-mail or lookalike address. The recipient presses Reply and, unless they inspect the address, writes to the attacker.',
        },
        {
          type: 'example',
          title: 'Executive impersonation with Reply-To diversion',
          text: 'The display name matches Contoso’s chief executive, the address uses a free-mail provider, and replies go to a second, different address. Authentication passes – for the free-mail provider.',
          code: [
            'Authentication-Results: mx1.contoso.example;',
            '    spf=pass smtp.mailfrom=freemail.example;',
            '    dkim=pass header.d=freemail.example;',
            '    dmarc=pass header.from=freemail.example',
            'From: "Dana Reyes" <dana.reyes.office@freemail.example>',
            'Reply-To: <d.reyes.exec@mailbox.example.net>',
            'To: <finance.team@contoso.example>',
            'Subject: Quick favour – are you at your desk?',
          ].join('\n'),
        },
        {
          type: 'paragraph',
          text: 'A legitimate Reply-To mismatch is common: newsletters direct replies to a support desk, and mailing lists point replies at the original author. Weigh the mismatch alongside other evidence: a Reply-To on a free-mail or newly seen domain, combined with an executive display name and an urgent request, is significant; a Reply-To on the same organisation’s support domain usually is not.',
        },
        {
          type: 'paragraph',
          text: '**Compromised accounts** are the hardest case because every technical check passes legitimately. The message comes from the real mailbox, through the real infrastructure, sometimes as a reply in a genuine thread. Signals are behavioural: an unusual request (new bank details, an unexpected shared document), a change in writing style, a sending time or client that does not match the person, a new mail rule, or a confirmed sign-in from an unexpected location in the organisation’s logs. The appropriate response is to contact the account owner through a known, independent channel – not by replying.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Report compromised third parties carefully',
          text: 'If a supplier’s genuine account appears to be compromised, alert the supplier using contact details you already hold, not those in the suspicious message. Their DMARC configuration is not at fault and cannot fix the problem.',
        },
      ],
    },
    {
      id: 'classification',
      title: 'Classifying and recording impersonation',
      level: 'advanced',
      blocks: [
        {
          type: 'diagram',
          title: 'Impersonation classification flow',
          description: 'A decision sequence for classifying a sender impersonation, using trusted authentication results.',
          steps: [
            { label: 'Is the From domain the genuine trusted domain?', detail: 'Compare against your list of known domains, decoding any xn-- labels.' },
            { label: 'If genuine: did DMARC pass?', detail: 'Fail → exact-domain spoofing (or misconfigured legitimate sender). Pass → genuine or compromised sender; assess behaviour.' },
            { label: 'If not genuine: is it similar?', detail: 'Similar → lookalike, cousin, typo or homoglyph domain. Unrelated → display-name spoofing or free-mail impersonation.' },
            { label: 'Check Reply-To and envelope', detail: 'Note where replies and bounces go; diversion strengthens the impersonation finding.' },
            { label: 'Record evidence and hypothesis', detail: 'State the technique, the supporting fields, the provenance of each result and any ATT&CK mapping as a hypothesis.' },
          ],
        },
        {
          type: 'paragraph',
          text: 'Precision in the write-up pays off. “Spoofed email from Northwind Bank” could mean any of six different things. “From domain `northwind-bank-secure.example` (registered by unknown party; not a Northwind domain) passed SPF, DKIM and DMARC for itself; display name ‘Northwind Bank Security’; Reply-To to a free-mail address” tells the next analyst exactly what happened and which controls are relevant.',
        },
        {
          type: 'table',
          caption: 'Cautious ATT&CK mapping for impersonation findings',
          headers: ['Observation', 'Possible mapping', 'Notes'],
          rows: [
            ['Phishing message impersonating a trusted sender', '[T1566 Phishing](https://attack.mitre.org/techniques/T1566/)', 'Refine to a sub-technique only when the delivery vector (attachment or link) is clear.'],
            ['Lookalike domain registered for the campaign', '[T1583.001 Acquire Infrastructure: Domains](https://attack.mitre.org/techniques/T1583/001/)', 'Requires evidence that the domain was acquired by the adversary, not merely that it exists.'],
            ['Messages precisely targeted at named finance staff using executive names', '[T1589 Gather Victim Identity Information](https://attack.mitre.org/techniques/T1589/)', 'An inference about prior reconnaissance; mark as inferred.'],
          ],
        },
        {
          type: 'callout',
          tone: 'standard',
          title: 'Hypothesis, not attribution',
          text: 'Technique mappings describe observed behaviour to support detection and reporting. They do not identify an actor. Avoid naming groups unless your organisation’s threat intelligence process has established attribution separately.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'Display-name spoofing', definition: 'Placing a trusted name in the free-text part of the From field while using an unrelated address.' },
    { term: 'Exact-domain spoofing', definition: 'Forging the trusted domain itself in the From address; addressed by DMARC enforcement.', glossaryId: 'spoofing' },
    { term: 'Lookalike domain', definition: 'A separately registered domain designed to be mistaken for a trusted one.', glossaryId: 'lookalike-domain' },
    { term: 'Typosquatting', definition: 'Registering misspellings of a trusted domain to catch errors or deceive readers.', glossaryId: 'typosquatting' },
    { term: 'Homoglyph', definition: 'A character that looks the same as, or very similar to, another character, often from a different script.', glossaryId: 'homoglyph' },
    { term: 'Punycode', definition: 'The ASCII encoding of internationalised domain labels, recognisable by the `xn--` prefix.', glossaryId: 'punycode' },
    { term: 'Reply-To', definition: 'A header field naming where replies should be sent; may differ legitimately or be abused for diversion.', glossaryId: 'reply-to' },
    { term: 'Business email compromise (BEC)', definition: 'Fraud that uses impersonated or compromised business email to request payments or sensitive data.', glossaryId: 'bec' },
  ],
  misconceptions: [
    {
      misconception: 'DMARC stops email spoofing.',
      correction: 'DMARC enforcement stops exact-domain spoofing of domains that publish an enforcing policy. It does not stop display-name spoofing, lookalike domains, free-mail impersonation or compromised accounts.',
    },
    {
      misconception: 'If SPF, DKIM and DMARC all pass, the sender is who they claim to be.',
      correction: 'Passing means the From domain authorised the message. If that domain is a lookalike or a compromised account’s domain, the sender is still not who the recipient believes.',
    },
    {
      misconception: 'A domain beginning `xn--` is always malicious.',
      correction: 'Punycode is the normal encoding for legitimate internationalised domains. It is suspicious when the decoded form imitates a known Latin-script brand or mixes scripts.',
    },
    {
      misconception: 'A Reply-To that differs from From always indicates phishing.',
      correction: 'Lists, newsletters and support systems legitimately set Reply-To. The mismatch is significant in combination with other signals, such as free-mail addresses and urgent requests.',
    },
  ],
  exercise: {
    title: 'Classify three impersonations',
    scenario: 'Contoso’s finance team reports three messages. (1) `From: "Northwind Bank" <service@northwind-bank.example>` with `dmarc=fail header.from=northwind-bank.example` and a link to a sign-in page. (2) `From: "Dana Reyes" <dana.reyes.office@freemail.example>` asking for gift cards, with `dmarc=pass header.from=freemail.example`. (3) `From: Accounts <accounts@xn--fabrikm-7fg.example>`, rendered in the client as `fabrikаm.example` with a Cyrillic “а”, passing SPF, DKIM and DMARC for itself, requesting a change of bank details.',
    tasks: [
      'Classify each message using the taxonomy in this chapter.',
      'For each, state whether DMARC enforcement by the domain owner could have prevented delivery.',
      'Suggest a reasonable ATT&CK mapping for message 3 and how you would phrase it.',
      'What action would you recommend for message 3 beyond blocking the domain?',
    ],
    solution: [
      '(1) Exact-domain spoofing. (2) Display-name and free-mail impersonation of an executive. (3) Homoglyph lookalike domain, with a payment-diversion (BEC) request.',
      '(1) Yes, if Northwind publishes an enforcing policy and Contoso applies it. (2) No – the free-mail domain legitimately authenticates. (3) No – the lookalike domain is authenticated by its owner, the attacker.',
      'T1566 Phishing for the message; T1583.001 Acquire Infrastructure: Domains as a hypothesis that the lookalike was registered for this campaign. Phrase it as “behaviour consistent with”, not as attribution.',
      'Alert finance to verify any bank-detail change with Fabrikam through known contact details; search for other messages from the domain or with similar requests; notify Fabrikam through an established channel.',
    ],
    analyserLink: {
      label: 'Analyse a lookalike domain',
      description: 'Inspect a message whose sender domain uses confusable Unicode characters.',
      section: 'identity',
      sampleId: 'unicode-lookalike',
    },
  },
  quiz: [
    {
      id: 'soc-ch14-q1',
      question: 'Which impersonation technique is DMARC enforcement designed to stop?',
      options: [
        { id: 'a', text: 'Lookalike domains', correct: false, explanation: 'A lookalike is a different domain whose owner can authenticate it.' },
        { id: 'b', text: 'Exact-domain spoofing of the From domain', correct: true, explanation: 'Correct. DMARC checks that the From domain authorised the message.' },
        { id: 'c', text: 'Display-name spoofing', correct: false, explanation: 'DMARC does not evaluate the display name.' },
        { id: 'd', text: 'Compromised accounts', correct: false, explanation: 'Mail from a compromised account authenticates legitimately.' },
      ],
    },
    {
      id: 'soc-ch14-q2',
      question: 'A domain in a link starts with `xn--`. What does that indicate?',
      options: [
        { id: 'a', text: 'It is definitely malicious', correct: false, explanation: 'Many legitimate internationalised domains use punycode.' },
        { id: 'b', text: 'It is the ASCII encoding of an internationalised domain label', correct: true, explanation: 'Correct. Decode it and compare with the brand it may imitate.' },
        { id: 'c', text: 'It is a DKIM selector', correct: false, explanation: 'Selectors appear in `s=` and DNS names, not this way.' },
        { id: 'd', text: 'It is an encrypted URL', correct: false, explanation: 'Punycode is an encoding, not encryption.' },
      ],
    },
    {
      id: 'soc-ch14-q3',
      question: 'A message from `"Contoso IT" <helpdesk@freemail.example>` passes DMARC. What is the best classification?',
      options: [
        { id: 'a', text: 'Legitimate, because DMARC passed', correct: false, explanation: 'DMARC passed for freemail.example, not for Contoso.' },
        { id: 'b', text: 'Exact-domain spoofing', correct: false, explanation: 'The From domain is not Contoso’s domain.' },
        { id: 'c', text: 'Display-name impersonation using free mail', correct: true, explanation: 'Correct. Only the display name claims to be Contoso.' },
        { id: 'd', text: 'Homoglyph domain', correct: false, explanation: 'No confusable characters are involved.' },
      ],
    },
    {
      id: 'soc-ch14-q4',
      question: 'Which DMARC tag specifically sets policy for non-existent subdomains?',
      options: [
        { id: 'a', text: '`np`', correct: true, explanation: 'Correct. RFC 9989 defines np for non-existent subdomains.' },
        { id: 'b', text: '`aspf`', correct: false, explanation: 'aspf sets SPF alignment mode.' },
        { id: 'c', text: '`rua`', correct: false, explanation: 'rua lists aggregate report destinations.' },
        { id: 'd', text: '`fo`', correct: false, explanation: 'fo controls failure reporting options.' },
      ],
    },
    {
      id: 'soc-ch14-q5',
      question: 'Which evidence most strongly suggests a compromised genuine account rather than spoofing?',
      options: [
        { id: 'a', text: 'DMARC fail for the claimed domain', correct: false, explanation: 'That suggests spoofing, not compromise.' },
        { id: 'b', text: 'Aligned DMARC pass plus an unusual request and a new forwarding rule on the mailbox', correct: true, explanation: 'Correct. Genuine authentication plus behavioural anomalies point to compromise.' },
        { id: 'c', text: 'A display name that differs from the address', correct: false, explanation: 'That is typical of display-name spoofing.' },
        { id: 'd', text: 'An `xn--` domain', correct: false, explanation: 'That points to a lookalike domain.' },
      ],
    },
    {
      id: 'soc-ch14-q6',
      question: 'How should an ATT&CK mapping for a lookalike-domain phishing campaign be presented?',
      options: [
        { id: 'a', text: 'As proof of which threat actor sent it', correct: false, explanation: 'Technique mappings do not identify actors.' },
        { id: 'b', text: 'As a hypothesis about observed behaviour, with supporting evidence', correct: true, explanation: 'Correct. Mappings support detection and reporting, not attribution.' },
        { id: 'c', text: 'It should not be mapped at all', correct: false, explanation: 'Mapping is useful when justified and appropriately qualified.' },
        { id: 'd', text: 'Always as T1589', correct: false, explanation: 'T1589 concerns gathering identity information, which may not be evidenced.' },
      ],
    },
    {
      id: 'soc-ch14-q7',
      question: 'Why is a Reply-To mismatch alone weak evidence of phishing?',
      options: [
        { id: 'a', text: 'Reply-To is never displayed', correct: false, explanation: 'Clients use it when replying, and it can be inspected.' },
        { id: 'b', text: 'Lists, newsletters and support systems commonly set it legitimately', correct: true, explanation: 'Correct. Context determines significance.' },
        { id: 'c', text: 'Reply-To is protected by DMARC', correct: false, explanation: 'DMARC does not evaluate Reply-To.' },
        { id: 'd', text: 'It is always identical to Return-Path', correct: false, explanation: 'Reply-To and Return-Path are independent.' },
      ],
    },
  ],
  summaryPoints: [
    'Impersonation can target the display name, the From domain, a lookalike domain or a genuine compromised account.',
    'DMARC enforcement stops exact-domain spoofing only; lookalikes and free-mail impersonation authenticate for their own domains.',
    'Homoglyph domains use confusable characters and appear in DNS as `xn--` punycode labels; decode and compare.',
    'Reply-To diversion is common in conversational fraud but has many legitimate uses.',
    'Compromised accounts pass all checks; rely on behavioural evidence and out-of-band verification.',
    'Record the exact technique and evidence, and present ATT&CK mappings as hypotheses.',
  ],
  references: [
    { title: 'RFC 9989 – Domain-Based Message Authentication, Reporting, and Conformance (DMARC)', url: 'https://www.rfc-editor.org/rfc/rfc9989.html', publisher: 'RFC Editor' },
    { title: 'RFC 5890 – Internationalized Domain Names for Applications (IDNA): Definitions and Document Framework', url: 'https://www.rfc-editor.org/rfc/rfc5890.html', publisher: 'RFC Editor' },
    { title: 'Unicode Technical Standard #39 – Unicode Security Mechanisms', url: 'https://www.unicode.org/reports/tr39/', publisher: 'Unicode Consortium' },
    { title: 'Acquire Infrastructure: Domains (T1583.001)', url: 'https://attack.mitre.org/techniques/T1583/001/', publisher: 'MITRE ATT&CK' },
    { title: 'Email security and anti-spoofing', url: 'https://www.ncsc.gov.uk/collection/email-security-and-anti-spoofing', publisher: 'UK National Cyber Security Centre' },
  ],
  analyserLinks: [
    { label: 'Reply-To mismatch', description: 'Compare From, Reply-To and envelope identities.', section: 'identity', sampleId: 'reply-to-mismatch' },
    { label: 'Executive impersonation', description: 'Investigate a display-name impersonation of an executive.', section: 'identity', sampleId: 'executive-impersonation' },
    { label: 'Spoofed bank', description: 'See exact-domain spoofing fail DMARC.', section: 'authentication', sampleId: 'spoofed-bank' },
  ],
}

export default chapter
