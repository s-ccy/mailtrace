import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch04',
  pathId: 'soc',
  number: 4,
  title: 'Header Fields and Their Security Significance',
  summary: 'Examine the individual header fields that matter most in phishing and BEC investigations — who writes them, how they are abused and how to interpret them without over- or under-reacting.',
  audience: 'SOC analysts and incident responders handling phishing, spoofing and business email compromise reports.',
  difficulty: 'intermediate',
  estimatedMinutes: 35,
  introduction: [
    'Chapter 3 gave you a workflow for reading headers as a whole. This chapter examines the fields themselves. For each important field you will learn who normally writes it, what it legitimately means, how attackers abuse it and what an analyst can and cannot conclude from it.',
    'The emphasis is on calibrated judgement. A `Reply-To` that differs from `From` is normal for a newsletter and alarming for a supplier’s bank-detail change. A `Return-Path` on an unrelated domain is routine for a bulk email platform and significant when combined with a DMARC failure. Context turns observations into findings.',
  ],
  objectives: [
    'Explain the purpose, writer and trust level of the key originator, identification, trace and authentication fields.',
    'Recognise common abuse patterns: display-name spoofing, reply diversion, look-alike domains, fake reply threads and forged trace data.',
    'Distinguish fields that are sender claims from fields written by receiving infrastructure.',
    'Assess identity mismatches in context rather than as automatic verdicts.',
    'Map header-based observations to MITRE ATT&CK techniques only where evidence justifies it.',
  ],
  prerequisites: [
    'Chapter 3 – Understanding Email Headers.',
    'Basic understanding of DNS domain names.',
  ],
  sections: [
    {
      id: 'originator-fields',
      title: 'Originator fields: From, Sender and Reply-To',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: '**`From:`** identifies the author and is mandatory. It is the identity users see and the identity DMARC protects. Because the sending client writes it, it can contain any domain unless the receiving system enforces DMARC for that domain. Look at three things: the display name, the local part and the domain. Impersonation can target any of them.',
        },
        {
          type: 'list',
          items: [
            '**Exact-domain spoofing** — the From domain is the real organisation’s domain. DMARC with an enforcing policy is designed to stop this; check your own Authentication-Results.',
            '**Look-alike domains** — `northwind-bank.example` versus `northwlnd-bank.example` or `northwind-bank-secure.example`. These can pass SPF, DKIM and DMARC because the attacker owns the domain. Registering such domains maps to [T1583.001 Acquire Infrastructure: Domains](https://attack.mitre.org/techniques/T1583/001/) when you have evidence of it.',
            '**Display-name impersonation** — the real address is unrelated, but the display name says “Northwind Bank” or a colleague’s name.',
            '**Compromised legitimate accounts** — the From address is genuine and fully authenticated because the attacker controls the real mailbox. Header authentication cannot detect this; behaviour and content can.',
          ],
        },
        {
          type: 'paragraph',
          text: '**`Sender:`** identifies the agent responsible for transmission when that differs from the author, for example an assistant sending on behalf of a manager or a platform sending for a customer. Some clients display it as “sent on behalf of”. It is legitimate but rarely seen, and a `Sender` from an unrelated domain can explain an otherwise puzzling authentication result.',
        },
        {
          type: 'paragraph',
          text: '**`Reply-To:`** tells clients where to send replies. It is common for newsletters, ticketing systems and shared mailboxes. In business email compromise it is the quiet workhorse: the From looks right (perhaps a compromised or look-alike address), and the Reply-To diverts the conversation to an attacker-controlled mailbox. Users rarely notice, because clients fill in the reply address automatically.',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Context for Reply-To mismatches',
          text: 'A Reply-To on a different domain is unremarkable for marketing or support platforms. It is high-signal when the message requests money, credentials, gift cards or changes to payment details, or when the Reply-To is a free-mail or newly seen domain.',
        },
      ],
    },
    {
      id: 'envelope-and-trace',
      title: 'Return-Path, Received and Delivered-To',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: '**`Return-Path:`** records the envelope sender (the `MAIL FROM` reverse-path) and is added by the final delivery system. It is where bounces go and it is the identity SPF primarily evaluates. Bulk mail platforms routinely use their own bounce domains (for example `bounces.mailer.test`) so that they can process non-delivery reports. A Return-Path on an unrelated domain therefore does not prove spoofing; it tells you which infrastructure handled bounces and which SPF record was checked.',
        },
        {
          type: 'paragraph',
          text: 'An empty Return-Path (`<>`) is the null reverse-path used by delivery status notifications and auto-replies so that they cannot cause bounce loops. Phishing messages occasionally imitate bounces to make a malicious attachment look like a returned message.',
        },
        {
          type: 'paragraph',
          text: '**`Received:`** fields record each hop. Their reliability depends entirely on who wrote them: fields added by your own infrastructure are evidence; fields below your trust boundary are claims that may be accurate, inaccurate or fabricated. Chapters 6 to 8 are devoted to them.',
        },
        {
          type: 'paragraph',
          text: '**`Delivered-To:`** and similar fields (not standardised in RFC 5322) are added by some delivery systems to record the actual mailbox. They are useful for confirming which recipient received a particular copy, especially when the visible `To:` is a list or is empty.',
        },
      ],
    },
    {
      id: 'identification-threading',
      title: 'Message-ID, In-Reply-To and References',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: '**`Message-ID:`** should be globally unique. The right-hand side often reveals the generating platform (a mailbox provider, a marketing platform or a specific mail library). It is not authenticated, but a Message-ID that names infrastructure unrelated to the claimed sender can corroborate other evidence. Its most important operational use is as a search key: message trace tools and SIEM email logs index it, so you can find every copy delivered across the organisation.',
        },
        {
          type: 'paragraph',
          text: '**`In-Reply-To:`** and **`References:`** link a message to earlier ones in a thread. Attackers add a fake `RE:` to the subject and sometimes fabricate these fields to make a first-contact message look like part of an ongoing conversation. When a thread is hijacked from a compromised mailbox, these fields may reference real earlier messages — check your mail logs to see whether the referenced Message-IDs exist in your environment.',
        },
        {
          type: 'example',
          title: 'A fabricated reply thread in a payment-change request',
          text: 'The subject and threading fields suggest an existing conversation, but neither referenced Message-ID exists in the organisation’s message trace, the From address is a look-alike of the supplier’s real domain (`fabrikam.example`), and the Reply-To diverts responses to a free-mail-style domain.',
          code: [
            'From: "Jordan Lee | Fabrikam" <jordan.lee@fabrikam-invoices.example>',
            'Reply-To: jordan.lee.fabrikam@mailbox-free.test',
            'To: accounts.payable@contoso.example',
            'Subject: RE: RE: Updated remittance details for Q1',
            'In-Reply-To: <CAF91x2-77QZ@mail.fabrikam.example>',
            'References: <CAE10b4-12AA@mail.contoso.example> <CAF91x2-77QZ@mail.fabrikam.example>',
            'Message-ID: <5520.1734@web-sender.test>',
            'Date: Thu, 10 Dec 2026 07:45:12 +0000',
          ].join('\n'),
        },
      ],
    },
    {
      id: 'authentication-fields',
      title: 'Authentication fields at a glance',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Later chapters cover SPF, DKIM, DMARC and ARC in depth. Here is what each related field means in a header review, and who writes it.',
        },
        {
          type: 'table',
          caption: 'Authentication-related header fields',
          headers: ['Field', 'Written by', 'What it tells you', 'Caution'],
          rows: [
            ['`Authentication-Results`', 'A receiving system (RFC 8601)', 'Results of SPF, DKIM, DMARC and other checks as that system saw them', 'Trust only instances written by your own infrastructure (check the service identifier).'],
            ['`Received-SPF`', 'A receiving system (RFC 7208 section 9.1)', 'An SPF result with details such as the client IP and envelope sender', 'Same provenance issue as Authentication-Results.'],
            ['`DKIM-Signature`', 'The signing domain’s infrastructure', 'Which domain (`d=`) signed, which selector (`s=`) and which headers (`h=`)', 'Its presence proves nothing until verified; a forged or broken signature looks identical.'],
            ['`ARC-Seal`, `ARC-Message-Signature`, `ARC-Authentication-Results`', 'Intermediaries such as forwarders and lists (RFC 8617)', 'Authentication results observed by earlier handlers', 'Useful only for sealers you have chosen to trust; ARC is experimental.'],
          ],
        },
        {
          type: 'callout',
          tone: 'standard',
          title: 'What a pass does and does not mean',
          text: 'SPF pass means the connecting IP was authorised by the envelope sender’s (or HELO) domain. DKIM pass means a domain signed the message and the signed parts were not altered. DMARC pass means at least one of those passes is aligned with the From domain. None of them means the content is safe or that the sender is who the display name claims.',
        },
      ],
    },
    {
      id: 'content-and-list-fields',
      title: 'Subject, Date, List and client fields',
      level: 'core',
      blocks: [
        {
          type: 'list',
          items: [
            '**`Subject:`** — decode encoded words. Look for urgency, fake ticket or invoice numbers, fake reply/forward prefixes and the recipient’s name or employer inserted for personalisation.',
            '**`Date:`** — written by the sender. Compare it with your border `Received` timestamp. A large discrepancy can reflect a misconfigured client, a delayed queue or a deliberately back-dated message; it is context, not proof.',
            '**`List-Id`, `List-Unsubscribe`, `List-Unsubscribe-Post`** — added by list managers and bulk senders (RFC 2369, RFC 2919, RFC 8058). Their presence suggests bulk or list traffic. Never visit an unsubscribe link from a suspected phishing message.',
            '**`User-Agent`, `X-Mailer`** — optional fields naming the composing software. Attacker tooling sometimes leaves distinctive values; legitimate clients often omit them. Treat values as hints for clustering related messages.',
            '**`X-Originating-IP` and similar** — some webmail providers record the client IP of the user who composed the message. Not standardised, often absent or removed for privacy, and only as trustworthy as the system that wrote it.',
          ],
        },
      ],
    },
    {
      id: 'mismatch-matrix',
      title: 'Interpreting identity mismatches',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Most header findings are mismatches between identities. The matrix below summarises typical interpretations. It is a triage aid based on common practice; always combine it with authentication results and the message’s purpose.',
        },
        {
          type: 'table',
          caption: 'Identity mismatches and typical interpretations',
          headers: ['Observation', 'Common benign explanation', 'Concerning when…'],
          rows: [
            ['Return-Path domain ≠ From domain', 'Bulk platform or bounce-handling subdomain', 'DMARC fails, or the Return-Path domain is unrelated and newly seen'],
            ['Reply-To domain ≠ From domain', 'Support desk, newsletter, shared mailbox', 'The message requests payment, credentials or sensitive data; Reply-To is free-mail or look-alike'],
            ['Display name names a brand or colleague but address is unrelated', 'Personal account of a known contact', 'Display name imitates an internal executive, finance contact or well-known brand'],
            ['From domain resembles a known domain', 'Legitimate sister domain or rebrand', 'Character substitutions, extra words (“-secure”, “-billing”) or different TLD'],
            ['Message-ID domain ≠ From domain', 'Sending platform generates its own IDs', 'Combined with other mismatches, or an ID format unusual for the claimed sender'],
            ['Threading fields reference unknown messages', 'Conversation started elsewhere (external participant)', 'First contact presented as a reply; subject with fake RE: prefix'],
          ],
        },
        {
          type: 'diagram',
          title: 'Decision flow for an identity mismatch',
          description: 'A simplified triage flow showing how authentication and purpose change the weight of a mismatch.',
          steps: [
            { label: 'Record the mismatch with exact values', detail: 'For example Reply-To on mailbox-free.test while From is fabrikam.example.' },
            { label: 'Check your own DMARC result for the From domain', detail: 'Fail suggests spoofing of that domain; pass means the domain (or its sender) authorised the message.' },
            { label: 'Check whether the From domain is the real organisation or a look-alike', detail: 'A look-alike can pass DMARC for itself.' },
            { label: 'Assess the request in the body', detail: 'Payment changes, credential prompts and urgent secrecy raise the weight of any mismatch.' },
            { label: 'Check history', detail: 'Has this sender, Reply-To or domain been seen before in your mail logs?' },
            { label: 'Decide: benign, suspicious or malicious; escalate per playbook', detail: 'Record the reasoning, not just the verdict.' },
          ],
        },
      ],
    },
    {
      id: 'mitre-mapping',
      title: 'Mapping header observations to MITRE ATT&CK',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'MITRE ATT&CK describes adversary behaviours, not individual indicators. Map a case to a technique only when the evidence supports the behaviour, and state your confidence.',
        },
        {
          type: 'list',
          items: [
            '[T1566 Phishing](https://attack.mitre.org/techniques/T1566/) — appropriate when a message attempts to deceive a recipient into an action that benefits the attacker. Use sub-techniques when the delivery method is clear: T1566.001 for malicious attachments, T1566.002 for malicious links.',
            '[T1583.001 Acquire Infrastructure: Domains](https://attack.mitre.org/techniques/T1583/001/) — appropriate when you have evidence the adversary registered a look-alike domain, for example a newly registered domain closely imitating your supplier’s. A mismatched display name alone does not justify it.',
            'Header fields alone rarely justify a mapping for activities that happen outside email, such as reconnaissance. Avoid mapping techniques you cannot evidence.',
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Association is not attribution',
          text: 'Mapping a message to a technique describes what happened. It does not identify a particular threat group, and shared techniques are not evidence that two incidents are related.',
        },
      ],
    },
    {
      id: 'advanced-field-abuse',
      title: 'Advanced: subtler field abuse',
      level: 'advanced',
      blocks: [
        {
          type: 'list',
          items: [
            '**Multiple addresses in From.** A From containing two mailboxes, one of them a trusted domain, can confuse DMARC processing (RFC 9989 section 11.5 discusses this). Many receivers reject such messages; if one reached a mailbox, record it as a significant finding.',
            '**Address-like display names with look-alike characters.** A display name such as `"payments@northwind-bank.example"` combined with Unicode homoglyphs can survive casual inspection in clients that show only the name.',
            '**Sender versus From discrepancies.** Some clients show “on behalf of”; others do not. Attackers who control a legitimate sending platform may set `Sender` to the platform and `From` to an impersonated brand.',
            '**Forged Authentication-Results.** An attacker can include an `Authentication-Results` field claiming `dmarc=pass` with your organisation’s service identifier. Conforming border MTAs remove such fields (RFC 8601 section 5); check whether yours does and never trust results positioned below your boundary.',
            '**Header injection in web forms.** Poorly written contact forms can allow attackers to inject additional headers into mail sent from a legitimate server. The resulting messages authenticate as the legitimate organisation. The OWASP cheat sheets describe input validation that prevents this.',
          ],
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'Header From', definition: 'The author address in `From:`; the identity DMARC protects and users see.', glossaryId: 'header-from' },
    { term: 'Reply-To', definition: 'A field directing replies to an alternative address; frequently abused for reply diversion in BEC.', glossaryId: 'reply-to' },
    { term: 'Return-Path', definition: 'The envelope sender recorded at delivery; identity checked by SPF and target of bounces.', glossaryId: 'return-path' },
    { term: 'Message-ID', definition: 'Unique message identifier, key for searching mail logs across the organisation.', glossaryId: 'message-id' },
    { term: 'Lookalike domain', definition: 'A domain crafted to resemble a trusted one through character substitution, added words or a different TLD.', glossaryId: 'lookalike-domain' },
    { term: 'Business email compromise (BEC)', definition: 'Fraud in which attackers impersonate or control a trusted business mailbox to redirect payments or obtain sensitive data.', glossaryId: 'bec' },
    { term: 'Alignment', definition: 'The DMARC requirement that the domain authenticated by SPF or DKIM matches the From domain (strictly or by organisational domain).', glossaryId: 'alignment' },
    { term: 'MITRE ATT&CK', definition: 'A knowledge base of adversary tactics and techniques used to describe observed behaviour.', glossaryId: 'mitre-attack' },
  ],
  misconceptions: [
    {
      misconception: 'If SPF, DKIM and DMARC all pass, the sender is who they claim to be.',
      correction: 'Passes confirm that the From domain authorised the message. Look-alike domains and compromised accounts produce passing results while still deceiving the recipient.',
    },
    {
      misconception: 'Any Reply-To that differs from From is malicious.',
      correction: 'Reply-To diversion is common and legitimate in newsletters and support systems. Its weight depends on the request and the domains involved.',
    },
    {
      misconception: 'A Return-Path on a different domain proves spoofing.',
      correction: 'Bulk and transactional senders normally use their own bounce domains. Check DMARC alignment and the sending platform before concluding anything.',
    },
    {
      misconception: 'A message with `RE:` in the subject is part of a real conversation.',
      correction: 'Subject prefixes and threading fields are written by the sender and can be fabricated. Verify referenced Message-IDs against your own logs.',
    },
  ],
  exercise: {
    title: 'Assess a supplier bank-detail change request',
    scenario: 'Accounts payable receives a message that appears to come from a regular supplier, asking for future payments to go to a new account. The SOC is asked whether it is genuine.',
    tasks: [
      'Open the bec-bank-change sample in the Identity view.',
      'List the From display name, From address, Reply-To and Return-Path, and note each domain.',
      'Determine whether the From domain is the supplier’s real domain or a look-alike.',
      'Read the receiving organisation’s Authentication-Results and record the SPF, DKIM and DMARC outcomes and the domains they refer to.',
      'Check the threading fields and decide whether the message claims to continue an existing conversation.',
      'Write a short assessment and recommend next steps, including any MITRE ATT&CK mapping with confidence.',
    ],
    solution: [
      'Expect to find a From domain that closely resembles but is not identical to the supplier’s, and a Reply-To on an unrelated domain.',
      'Authentication may well pass — for the look-alike domain. That is consistent with an attacker who registered their own domain and configured it correctly.',
      'Threading fields that reference Message-IDs absent from your logs indicate a fabricated conversation.',
      'Recommended steps: do not act on the request; confirm with the supplier using contact details already on file (not those in the email); search mail logs for other messages from the look-alike domain or to the Reply-To; block the domain if policy permits; notify finance.',
      'Mapping: T1566 (Phishing) with high confidence given the deceptive payment request; T1583.001 with medium confidence if domain registration data shows a newly registered look-alike.',
    ],
    analyserLink: {
      label: 'Open the BEC bank-change sample',
      description: 'Compare From, Reply-To and Return-Path identities and review authentication.',
      section: 'identity',
      sampleId: 'bec-bank-change',
    },
  },
  quiz: [
    {
      id: 'soc-ch04-q1',
      question: 'Which field does DMARC use as the identity to protect?',
      options: [
        { id: 'a', text: 'The domain of the `Return-Path` address', correct: false, explanation: 'Return-Path is the envelope sender, which SPF checks. DMARC compares it with the From domain via alignment.' },
        { id: 'b', text: 'The domain of the `From` address', correct: true, explanation: 'Correct. DMARC protects the author domain in RFC5322.From.' },
        { id: 'c', text: 'The display name in `From`', correct: false, explanation: 'DMARC does not evaluate display names.' },
        { id: 'd', text: 'The domain in `Message-ID`', correct: false, explanation: 'Message-ID is not used by DMARC.' },
      ],
    },
    {
      id: 'soc-ch04-q2',
      question: 'A message from a well-known marketing platform has a Return-Path on `bounces.mailer.test` and a From on `fabrikam.example`. Your gateway reports DKIM pass for `fabrikam.example` and DMARC pass. What is the most reasonable conclusion?',
      options: [
        { id: 'a', text: 'Spoofing, because the Return-Path domain differs', correct: false, explanation: 'Differing bounce domains are routine for bulk platforms.' },
        { id: 'b', text: 'fabrikam.example authorised the message via an aligned DKIM signature; the Return-Path reflects the platform’s bounce handling', correct: true, explanation: 'Correct. DKIM alignment provides the DMARC pass even though SPF relates to the platform’s domain.' },
        { id: 'c', text: 'The message content is guaranteed to be safe', correct: false, explanation: 'Authentication says nothing about content safety; a compromised platform account could still send malicious content.' },
        { id: 'd', text: 'SPF must have passed for fabrikam.example', correct: false, explanation: 'SPF evaluates the envelope domain (the platform’s bounce domain), not fabrikam.example.' },
      ],
    },
    {
      id: 'soc-ch04-q3',
      question: 'Why is Reply-To particularly important in business email compromise?',
      options: [
        { id: 'a', text: 'It determines whether DMARC passes', correct: false, explanation: 'DMARC does not consider Reply-To.' },
        { id: 'b', text: 'It silently redirects the victim’s replies to an attacker-controlled mailbox', correct: true, explanation: 'Correct. Clients use Reply-To automatically, so users rarely notice the diversion.' },
        { id: 'c', text: 'It is always hidden from mail logs', correct: false, explanation: 'It is a normal header field and appears in the message source.' },
        { id: 'd', text: 'It forces the message to bypass spam filtering', correct: false, explanation: 'Reply-To has no such effect.' },
      ],
    },
    {
      id: 'soc-ch04-q4',
      question: 'What is the main operational value of the Message-ID during an investigation?',
      options: [
        { id: 'a', text: 'It cryptographically proves who sent the message', correct: false, explanation: 'Message-ID is not authenticated.' },
        { id: 'b', text: 'It reveals the recipient’s IP address', correct: false, explanation: 'It contains no recipient information.' },
        { id: 'c', text: 'It is a search key for finding the same message in logs and other mailboxes', correct: true, explanation: 'Correct. Message trace and SIEM logs typically index Message-ID, enabling scoping.' },
        { id: 'd', text: 'It indicates the message’s spam score', correct: false, explanation: 'Spam scores are in vendor-specific fields.' },
      ],
    },
    {
      id: 'soc-ch04-q5',
      question: 'A message from `jordan.lee@fabrikam-invoices.example` (a look-alike of `fabrikam.example`) passes SPF, DKIM and DMARC. Which statement is correct?',
      options: [
        { id: 'a', text: 'The passes prove the message came from Fabrikam', correct: false, explanation: 'They prove only that fabrikam-invoices.example authorised it.' },
        { id: 'b', text: 'Passing results are impossible for a look-alike domain', correct: false, explanation: 'Anyone who registers a domain can configure SPF, DKIM and DMARC for it.' },
        { id: 'c', text: 'The results are consistent with an attacker who controls the look-alike domain', correct: true, explanation: 'Correct. Domain authentication protects exact domains, not resemblance.' },
        { id: 'd', text: 'DMARC should have failed because the domain contains the word “invoices”', correct: false, explanation: 'DMARC does not judge domain names semantically.' },
      ],
    },
    {
      id: 'soc-ch04-q6',
      question: 'When is mapping a case to T1583.001 (Acquire Infrastructure: Domains) justified?',
      options: [
        { id: 'a', text: 'Whenever the display name differs from the address', correct: false, explanation: 'Display-name abuse does not involve acquiring a domain.' },
        { id: 'b', text: 'When evidence indicates the adversary registered or obtained a domain used in the attack, such as a newly registered look-alike', correct: true, explanation: 'Correct. The technique describes acquiring domains; you need evidence of that behaviour.' },
        { id: 'c', text: 'For every phishing email, as a default', correct: false, explanation: 'Many phishing campaigns use compromised or free-mail accounts rather than acquired domains.' },
        { id: 'd', text: 'Only when the From domain fails DMARC', correct: false, explanation: 'A look-alike domain usually passes DMARC for itself; the failure is irrelevant to this technique.' },
      ],
    },
  ],
  summaryPoints: [
    'From is the identity users see and DMARC protects; display names are not authenticated.',
    'Reply-To and Return-Path mismatches are common and legitimate in many contexts; weigh them by purpose and authentication.',
    'Message-ID is an essential scoping key; threading fields can be fabricated.',
    'Authentication fields are statements by the system that wrote them — trust only your own.',
    'Look-alike domains and compromised accounts can pass all authentication checks.',
    'Map to MITRE ATT&CK only on evidence, and state confidence.',
  ],
  references: [
    { title: 'RFC 5322 – Internet Message Format', url: 'https://www.rfc-editor.org/rfc/rfc5322.html', publisher: 'RFC Editor', note: 'Originator, identification and trace field definitions.' },
    { title: 'RFC 9989 – Domain-Based Message Authentication, Reporting, and Conformance (DMARC)', url: 'https://www.rfc-editor.org/rfc/rfc9989.html', publisher: 'RFC Editor', note: 'Current DMARC core specification; obsoletes RFC 7489.' },
    { title: 'RFC 8601 – Message Header Field for Indicating Message Authentication Status', url: 'https://www.rfc-editor.org/rfc/rfc8601.html', publisher: 'RFC Editor' },
    { title: 'MITRE ATT&CK T1566 – Phishing', url: 'https://attack.mitre.org/techniques/T1566/', publisher: 'MITRE' },
    { title: 'MITRE ATT&CK T1583.001 – Acquire Infrastructure: Domains', url: 'https://attack.mitre.org/techniques/T1583/001/', publisher: 'MITRE' },
  ],
  analyserLinks: [
    { label: 'Reply-To mismatch', description: 'See how the analyser presents a Reply-To diverted to another domain.', section: 'identity', sampleId: 'reply-to-mismatch' },
    { label: 'Suspicious Return-Path', description: 'Examine an unrelated envelope sender alongside authentication results.', section: 'identity', sampleId: 'suspicious-return-path' },
    { label: 'Executive impersonation', description: 'Review display-name impersonation of an internal executive.', section: 'findings', sampleId: 'executive-impersonation' },
  ],
}

export default chapter
