import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch03',
  pathId: 'soc',
  number: 3,
  title: 'Understanding Email Headers',
  summary: 'Obtain complete headers, organise them into families, read them in the right order and build a repeatable header review workflow for SOC triage.',
  audience: 'SOC analysts performing first- and second-line review of reported or alerted emails.',
  difficulty: 'intermediate',
  estimatedMinutes: 30,
  introduction: [
    'Headers are the forensic record of an email. A typical business message delivered through a cloud mailbox and a security gateway can carry fifty or more header fields, many of them vendor-specific and most of them irrelevant to a given question. New analysts often either skim the headers and miss the crucial detail, or try to read every line and lose the thread.',
    'This chapter gives you a structured way to approach a header section: how to obtain it completely, how to group fields into families so you can ignore the noise, in what order to read them, and how to record what you find. Chapter 4 then examines the individual fields that carry the most security significance.',
    'Throughout, keep one principle in mind: a header field is a statement made by whichever system wrote it. Your job is to work out who made each statement and how much you trust them.',
  ],
  objectives: [
    'Obtain a complete, unmodified header section from common sources and recognise when a copy is incomplete.',
    'Group header fields into families: trace, originator, destination, identification, authentication, MIME, list and vendor-specific.',
    'Explain why order, duplicates and case matter when reading headers.',
    'Apply a repeatable top-down and bottom-up reading workflow.',
    'Interpret vendor-specific filtering headers with appropriate caution.',
    'Document header observations as evidence with clear provenance.',
  ],
  prerequisites: [
    'Chapter 1 – Anatomy of an Email Message.',
    'Chapter 2 – Internet Message Format and MIME.',
  ],
  sections: [
    {
      id: 'obtaining-headers',
      title: 'Obtaining complete headers',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Mail clients deliberately hide most header fields. Every mainstream client and webmail service provides an option to view the original message or its internet headers, but the wording and location vary between products and versions, so rely on your organisation’s internal guidance or the vendor’s current documentation rather than memorised menu paths.',
        },
        {
          type: 'paragraph',
          text: 'Prefer the complete original message over a headers-only copy. Headers alone are sufficient for routing and authentication analysis, but they omit the body, links and attachments. When you do work from pasted headers, check that the copy is complete: it should normally start with the most recent trace field (often `Received:` or `Return-Path:`) and include originator fields such as `From:` and `Date:` near the end.',
        },
        {
          type: 'list',
          items: [
            '**Truncated copies.** Some interfaces cut long header sections. If the bottom `Received:` field is missing or the author fields are absent, ask for the original file.',
            '**Re-wrapped lines.** Copying from a web page can join or split folded lines. Minor reflow is harmless for most analysis but invalidates DKIM verification.',
            '**Reporter’s headers instead of the original.** When a user forwards a message as an attachment, the outer message has the *reporter’s* headers. Analyse the attached `message/rfc822` part.',
            '**Journal or archive copies.** Archiving systems may add their own fields or wrap the original. Document which copy you analysed.',
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Practice: record your source',
          text: 'In the case notes, record exactly where the headers came from (mailbox export, report button, gateway quarantine, user paste), who supplied them and when. This matters later if two copies of the “same” message disagree.',
        },
      ],
    },
    {
      id: 'header-families',
      title: 'Header families: separating signal from noise',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'The fastest way to get oriented is to sort fields into families. Each family answers a different investigative question, and each is written by a different kind of system.',
        },
        {
          type: 'table',
          caption: 'Header families, their writers and the questions they answer',
          headers: ['Family', 'Typical fields', 'Usually written by', 'Question it helps answer'],
          rows: [
            ['Trace', '`Received`, `Return-Path`', 'Each relay; final delivery agent', 'Which systems handled it, in what order and when?'],
            ['Authentication', '`Authentication-Results`, `Received-SPF`, `DKIM-Signature`, `ARC-*`', 'Signers (DKIM) and receivers (results)', 'Is the claimed domain authorised, and who says so?'],
            ['Originator', '`From`, `Sender`, `Reply-To`', 'Author’s client or sending platform', 'Who claims to have sent it, and where do replies go?'],
            ['Destination', '`To`, `Cc`, `Delivered-To`', 'Author’s client; some by delivery systems', 'Who was it addressed to, and who actually received this copy?'],
            ['Identification and threading', '`Message-ID`, `In-Reply-To`, `References`', 'Originating system', 'Is it unique? Does it claim to be part of an existing conversation?'],
            ['Content description', '`Subject`, `Date`, `MIME-Version`, `Content-Type`', 'Author’s client', 'What does it say and how is it structured?'],
            ['List and bulk', '`List-Id`, `List-Unsubscribe`, `Precedence`, `Feedback-ID`', 'Mailing list software and bulk senders', 'Is this list or marketing traffic?'],
            ['Vendor-specific', '`X-…` fields from filters, gateways and mailbox providers', 'Specific products', 'What did a particular product conclude?'],
          ],
        },
        {
          type: 'paragraph',
          text: 'Fields whose names begin with `X-` are non-standard. RFC 6648 deprecated the practice of creating new `X-` names for standardised protocols, but the prefix remains ubiquitous for product-specific metadata. Their meaning is defined only by the vendor’s documentation, and their presence alone tells you nothing about authenticity — anyone can write `X-Spam-Status: No` into a message they send.',
        },
      ],
    },
    {
      id: 'reading-order',
      title: 'Order, duplicates and case',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Three structural properties of headers affect interpretation.',
        },
        {
          type: 'list',
          items: [
            '**Order.** Trace and many authentication fields are prepended, so newer statements appear above older ones. Author fields are not required to be in any particular order, but they are normally below the trace block. A `Received:` field sitting *below* the author fields, or an `Authentication-Results:` field below the sender’s own `Received:` fields, deserves a closer look.',
            '**Duplicates.** Some fields legitimately repeat (`Received`, `Authentication-Results`, `DKIM-Signature`, `Comments`). Others must appear at most once (`From`, `To`, `Subject`, `Date`, `Message-ID`, `Reply-To`, `Sender`). Duplicate singleton fields are a structural finding because different clients may display different copies.',
            '**Case and whitespace.** Field names are case-insensitive. `received:` and `Received:` are the same field; inconsistent capitalisation can fingerprint unusual software but is not by itself suspicious.',
          ],
        },
        {
          type: 'diagram',
          title: 'Reading direction in a header section',
          description: 'How the vertical position of fields relates to time and to who wrote them, for a typical inbound message.',
          steps: [
            { label: 'Top: fields added by your final delivery and internal systems', detail: 'Return-Path, internal Received hops, vendor filtering fields. Most recent.' },
            { label: 'Authentication-Results from your border', detail: 'Written by your receiving gateway or mailbox provider after it evaluated SPF, DKIM and DMARC.' },
            { label: 'Received field recording the external connection', detail: 'Your border server records the IP address that connected to it — the trust boundary (chapter 8).' },
            { label: 'Sender-side Received fields and signatures', detail: 'Added by the sending organisation’s systems or by anything the sender controls. Older; trust depends on authentication.' },
            { label: 'Author fields', detail: 'From, To, Subject, Date, Message-ID, MIME headers. Written at composition time.' },
            { label: 'Bottom of header section, then the empty line', detail: 'The body follows the separator.' },
          ],
        },
      ],
    },
    {
      id: 'workflow',
      title: 'A repeatable header review workflow',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Analysts who work quickly and accurately rarely read headers line by line. They ask a fixed sequence of questions, each tied to a family of fields. The workflow below is a common practice, not a standard; adapt it to your environment and playbooks.',
        },
        {
          type: 'list',
          ordered: true,
          items: [
            '**Identity claims.** Read `From`, `Sender`, `Reply-To` and `Return-Path`. Decode encoded words. Note every distinct domain.',
            '**Your verdict source.** Find the `Authentication-Results` field written by *your* infrastructure (match the authentication service identifier at the start of the field). Ignore results claiming to come from other systems until you have reason to trust them.',
            '**Trust boundary.** Locate the `Received` field in which your border server records the external connection. Note the connecting IP address and the HELO name.',
            '**Route.** Read the remaining `Received` fields bottom-up for context: sending infrastructure, relays, timestamps.',
            '**Threading.** Check `In-Reply-To` and `References`. A message claiming to reply to a conversation the recipient never had is a social engineering indicator.',
            '**Bulk and list context.** Check for `List-Id`, `List-Unsubscribe` and bulk sender identifiers that might explain authentication quirks.',
            '**Vendor verdicts.** Only then read product-specific fields, using vendor documentation to interpret them.',
            '**Record.** Write down each observation with the field it came from and which system wrote it.',
          ],
        },
        {
          type: 'example',
          title: 'Applying the workflow to a short header section',
          text: 'The synthetic header section below was delivered to `contoso.example`. Following the workflow: the From domain is `northwind-bank.example`; the reply address points to an unrelated free-mail-style domain; your own gateway (`mx.contoso.example`) reports SPF pass for `bulk-sender.test`, no DKIM signature and DMARC fail for the From domain; the external connection came from `203.0.113.77`. The identity claims do not hold up under your own infrastructure’s evaluation.',
          code: [
            'Received: from mx.contoso.example (10.20.0.5) by mbx02.contoso.example',
            '        with ESMTPS; Mon, 14 Dec 2026 16:02:11 +0000',
            'Authentication-Results: mx.contoso.example;',
            '        spf=pass smtp.mailfrom=bulk-sender.test;',
            '        dkim=none;',
            '        dmarc=fail (p=reject) header.from=northwind-bank.example',
            'Received: from relay.bulk-sender.test (relay.bulk-sender.test [203.0.113.77])',
            '        by mx.contoso.example with ESMTP; Mon, 14 Dec 2026 16:02:09 +0000',
            'Return-Path: <info@bulk-sender.test>',
            'From: "Northwind Bank" <security@northwind-bank.example>',
            'Reply-To: northwind.support.desk@mailbox-free.test',
            'To: alex.morgan@contoso.example',
            'Subject: Unusual sign-in detected on your account',
            'Date: Mon, 14 Dec 2026 16:01:40 +0000',
            'Message-ID: <a81f22.0c@relay.bulk-sender.test>',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'About Return-Path position',
          text: 'In this example `Return-Path` sits below the border `Received` field. That is not where a delivery agent would normally place it, so treat this copy as sender-supplied text. The envelope sender recorded by your own systems (via `smtp.mailfrom` in Authentication-Results) is the more reliable value.',
        },
        {
          type: 'paragraph',
          text: 'Notice that the conclusion relies on the `Authentication-Results` field written by `mx.contoso.example` — your own border — not on anything the sender wrote. The `Message-ID` domain matching the relay rather than the bank is consistent with this picture but would not be decisive on its own.',
        },
      ],
    },
    {
      id: 'vendor-headers',
      title: 'Vendor-specific filtering headers',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Mailbox providers and gateways add fields that summarise their own analysis. For example, Microsoft documents `X-Forefront-Antispam-Report` (containing values such as the connecting IP, the HELO string, the reverse DNS name, the spam filtering verdict and a category such as `PHSH` or `SPOOF`) and `X-Microsoft-Antispam` (bulk and phishing information), alongside the standard `Authentication-Results` field.',
        },
        {
          type: 'list',
          items: [
            'Use the vendor’s current documentation to interpret values. Meanings change over time and some fields are explicitly for the vendor’s internal diagnostics.',
            'Confirm the field was added by your tenant or gateway, not carried in from the sender. An attacker can include any `X-` field in a message; whether your platform removes or overwrites it depends on the product.',
            'Treat a vendor verdict as one input, with provenance “reported by product X”. It is not independent verification.',
            'Where a verdict is surprising, compare it with the underlying evidence (authentication results, route, content) rather than accepting or dismissing it outright.',
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Spam scores are not maliciousness scores',
          text: 'A low spam score means the product did not consider the message to be spam. Targeted phishing and business email compromise are often low-volume, well-authenticated messages that score as clean. Microsoft’s own documentation notes that in cloud organisations the SCL value alone does not determine how a message was filtered.',
        },
      ],
    },
    {
      id: 'documenting',
      title: 'Documenting header evidence',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'A good header note is short, specific and attributable. For each observation, record the field, the exact value (or a faithful excerpt), the system that wrote it and your interpretation. Keep facts and interpretation separate so that a reviewer can challenge your reasoning without re-reading the entire message.',
        },
        {
          type: 'table',
          caption: 'Example evidence table for a triage note',
          headers: ['Observation', 'Field and value', 'Written by', 'Interpretation'],
          rows: [
            ['DMARC failure', '`dmarc=fail (p=reject) header.from=northwind-bank.example`', '`mx.contoso.example` (our border)', 'The From domain did not authorise this message under DMARC.'],
            ['Reply diversion', '`Reply-To: northwind.support.desk@mailbox-free.test`', 'Sender', 'Replies would go to an unrelated domain.'],
            ['Connecting host', '`203.0.113.77` (`relay.bulk-sender.test`)', '`mx.contoso.example`', 'Source of the external connection; candidate IOC.'],
          ],
        },
      ],
    },
    {
      id: 'advanced-header-integrity',
      title: 'Advanced: header integrity and modification in transit',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'Headers are not immutable. Legitimate systems add, remove and rewrite fields, and understanding this explains many apparent anomalies.',
        },
        {
          type: 'list',
          items: [
            '**Removal of inbound authentication results.** RFC 8601 section 5 requires a conforming MTA to delete `Authentication-Results` fields that claim its own authentication service identifier but did not come from a trusted MTA. Not all products implement this identically.',
            '**Privacy stripping.** Some submission services remove or redact the originating client’s IP address from the first `Received` field.',
            '**Mailing lists** add `List-*` fields, may change the `Subject` (adding a tag) and may modify the body (adding a footer). Both changes can break DKIM signatures.',
            '**Security gateways** may rewrite URLs in the body for click-time scanning, add banners or change MIME structure. Analyse the version that best represents what the user saw, but know what the original contained.',
            '**DKIM-signed headers.** The `h=` tag of a DKIM signature lists the header fields covered. A field not listed can be added or altered in transit without invalidating the signature, which is why signers often over-sign `From`, `Subject` and `Date` to prevent additional instances being added.',
          ],
        },
        {
          type: 'paragraph',
          text: 'When you see a modification, ask whether a legitimate intermediary explains it before treating it as tampering. ARC (chapter 13) exists precisely to preserve authentication evidence across such intermediaries.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'Header section', definition: 'All header fields of a message, from the first line to the first empty line.' },
    { term: 'Trace field', definition: 'A field such as `Received` or `Return-Path` added in transit or at delivery to record handling.', glossaryId: 'received-header' },
    { term: 'Authentication-Results', definition: 'A field (RFC 8601) in which a receiving system records the results of SPF, DKIM, DMARC and other checks.', glossaryId: 'authentication-results' },
    { term: 'Authentication service identifier', definition: 'The first token of an Authentication-Results field naming the system that performed the checks.' },
    { term: 'Reply-To', definition: 'An originator field directing replies to an address other than the From address.', glossaryId: 'reply-to' },
    { term: 'Triage', definition: 'Rapid assessment of an alert or report to decide priority and next steps.', glossaryId: 'triage' },
    { term: 'Trust boundary', definition: 'The point in the header section above which fields were written by infrastructure you trust.', glossaryId: 'trust-boundary' },
  ],
  misconceptions: [
    {
      misconception: 'Headers are a tamper-proof log of a message’s journey.',
      correction: 'Headers are text. Fields written before the message reached your infrastructure can be forged, and legitimate intermediaries routinely add, remove and modify fields.',
    },
    {
      misconception: 'You should read every header field from top to bottom.',
      correction: 'Experienced analysts group fields into families and follow a question-driven workflow, reading the most authoritative evidence (your own systems’ results) first.',
    },
    {
      misconception: 'An `X-Spam-Status: No` or similar field means the message was scanned and found clean.',
      correction: 'Any sender can include such a field. It is meaningful only if you can confirm your own platform wrote it, and even then a spam verdict is not a phishing verdict.',
    },
    {
      misconception: 'Duplicate header fields always indicate an attack.',
      correction: 'Several fields legitimately repeat. Only duplicates of singleton fields such as From or Subject are non-conformant, and even those can come from buggy software.',
    },
  ],
  exercise: {
    title: 'Run the header workflow on a spoofed bank notice',
    scenario: 'A customer-facing team member reports a “security alert” apparently from Northwind Bank. The SOC has the original message.',
    tasks: [
      'Open the spoofed-bank sample in the analyser’s Headers view.',
      'Sort the fields into families using the table in this chapter.',
      'Identify which `Authentication-Results` field was written by the receiving organisation, and quote its SPF, DKIM and DMARC results.',
      'Locate the `Received` field recording the external connection and note the connecting IP and HELO name.',
      'Compare the From, Reply-To and Return-Path domains.',
      'Write a three-row evidence table separating fact, source and interpretation.',
    ],
    solution: [
      'The authentication field to rely on is the one whose service identifier matches the receiving organisation’s border server, positioned directly above that server’s Received field.',
      'Results showing DMARC failure for the bank’s domain mean the domain owner did not authorise the message, regardless of what the display name says.',
      'The external connection’s IP and HELO name come from the boundary `Received` field and are candidate indicators for scoping.',
      'Differing From, Reply-To and Return-Path domains are each worth recording; together with DMARC failure they strongly suggest impersonation.',
      'Your evidence table should attribute each value to the system that wrote it, as in the example in this chapter.',
    ],
    analyserLink: {
      label: 'Open the spoofed bank sample',
      description: 'Review header families, authentication results and identities.',
      section: 'headers',
      sampleId: 'spoofed-bank',
    },
  },
  quiz: [
    {
      id: 'soc-ch03-q1',
      question: 'A user forwards a suspicious message to the SOC as an attachment. Whose headers should you analyse?',
      options: [
        { id: 'a', text: 'The outer message, because it is the one the SOC received', correct: false, explanation: 'The outer message reflects the reporter’s forward, not the suspicious delivery.' },
        { id: 'b', text: 'The attached `message/rfc822` part, which contains the original message', correct: true, explanation: 'Correct. Attachment forwarding preserves the original headers inside the embedded part.' },
        { id: 'c', text: 'Both equally, merging their Received fields', correct: false, explanation: 'Merging would produce a misleading route. The outer message is context only.' },
        { id: 'd', text: 'Neither; forwarded messages cannot be analysed', correct: false, explanation: 'Attachment forwarding is the preferred way to report a message precisely because it can be analysed.' },
      ],
    },
    {
      id: 'soc-ch03-q2',
      question: 'Which field may legitimately appear multiple times in a message?',
      options: [
        { id: 'a', text: '`From`', correct: false, explanation: '`From` is a singleton; duplicates are non-conformant.' },
        { id: 'b', text: '`Subject`', correct: false, explanation: '`Subject` may appear at most once.' },
        { id: 'c', text: '`Received`', correct: true, explanation: 'Correct. Every relay prepends its own `Received` field.' },
        { id: 'd', text: '`Message-ID`', correct: false, explanation: '`Message-ID` may appear at most once.' },
      ],
    },
    {
      id: 'soc-ch03-q3',
      question: 'What does the prefix `X-` on a header field name tell you?',
      options: [
        { id: 'a', text: 'The field was added by a trusted security product', correct: false, explanation: 'Anyone can add an `X-` field, including the sender.' },
        { id: 'b', text: 'The field is non-standard; its meaning is defined by whoever uses it', correct: true, explanation: 'Correct. RFC 6648 deprecates creating new X- names for standards, but vendors still use them for product metadata.' },
        { id: 'c', text: 'The field is encrypted', correct: false, explanation: 'The prefix has nothing to do with encryption.' },
        { id: 'd', text: 'The field is ignored by all mail systems', correct: false, explanation: 'Many products read and act on their own X- fields.' },
      ],
    },
    {
      id: 'soc-ch03-q4',
      question: 'In the recommended workflow, why do you locate your own Authentication-Results field before reading the route?',
      options: [
        { id: 'a', text: 'Because it is always the first line of the header section', correct: false, explanation: 'It is often near the top but not necessarily first; identify it by its service identifier.' },
        { id: 'b', text: 'Because results written by your own infrastructure are the most trustworthy authentication evidence available', correct: true, explanation: 'Correct. Results from systems you control anchor the rest of the analysis.' },
        { id: 'c', text: 'Because Received fields are optional and rarely present', correct: false, explanation: 'Received fields are required of relays and are almost always present.' },
        { id: 'd', text: 'Because Authentication-Results proves the content is safe', correct: false, explanation: 'Authentication results speak to domain authorisation and integrity, not content safety.' },
      ],
    },
    {
      id: 'soc-ch03-q5',
      question: 'A message carries a low spam confidence value in a vendor header. What is the correct interpretation?',
      options: [
        { id: 'a', text: 'The message is not phishing', correct: false, explanation: 'Targeted phishing frequently scores low for spam.' },
        { id: 'b', text: 'The product did not classify it as spam; this is one reported input, not a safety verdict', correct: true, explanation: 'Correct. Record it with its provenance and weigh it alongside other evidence.' },
        { id: 'c', text: 'The sender’s domain has passed DMARC', correct: false, explanation: 'Spam scoring and DMARC are separate evaluations recorded in different fields.' },
        { id: 'd', text: 'The field must have been forged', correct: false, explanation: 'There is no basis for that assumption; check who wrote the field.' },
      ],
    },
    {
      id: 'soc-ch03-q6',
      question: 'Pasted headers end with `Received:` fields and contain no `From:` or `Subject:` fields. What should you suspect?',
      options: [
        { id: 'a', text: 'The message was sent without a sender', correct: false, explanation: '`From:` is mandatory; its absence from a pasted copy most likely means the copy is incomplete.' },
        { id: 'b', text: 'The copy is truncated; request the original message', correct: true, explanation: 'Correct. Author fields are normally at the bottom of the header section, so a cut-off copy loses them.' },
        { id: 'c', text: 'The message is a delivery status notification', correct: false, explanation: 'DSNs still have From and Subject fields.' },
        { id: 'd', text: 'Nothing; author fields are optional', correct: false, explanation: '`From` and `Date` are mandatory in RFC 5322.' },
      ],
    },
  ],
  summaryPoints: [
    'Obtain the complete original message whenever possible; note where your copy came from.',
    'Group fields into families — trace, authentication, originator, destination, identification, content, list and vendor — to focus on what matters.',
    'Newer trace and authentication fields sit above older ones; duplicates of singleton fields are a finding.',
    'Follow a question-driven workflow: identities, your own authentication results, trust boundary, route, threading, list context, vendor verdicts.',
    'Vendor `X-` fields are product claims to be interpreted with documentation and attributed carefully.',
    'Record every observation with its field, value, writer and interpretation.',
  ],
  references: [
    { title: 'RFC 5322 – Internet Message Format', url: 'https://www.rfc-editor.org/rfc/rfc5322.html', publisher: 'RFC Editor', note: 'Section 3.6 lists fields and their permitted occurrences.' },
    { title: 'RFC 8601 – Message Header Field for Indicating Message Authentication Status', url: 'https://www.rfc-editor.org/rfc/rfc8601.html', publisher: 'RFC Editor' },
    { title: 'RFC 6648 – Deprecating the "X-" Prefix and Similar Constructs in Application Protocols', url: 'https://www.rfc-editor.org/rfc/rfc6648.html', publisher: 'RFC Editor' },
    { title: 'Anti-spam message headers – Microsoft Defender for Office 365', url: 'https://learn.microsoft.com/en-us/defender-office-365/message-headers-eop-mdo', publisher: 'Microsoft Learn', note: 'Vendor documentation for X-Forefront-Antispam-Report and related fields.' },
    { title: 'NIST SP 800-177 Rev. 1 – Trustworthy Email', url: 'https://csrc.nist.gov/pubs/sp/800/177/r1/final', publisher: 'NIST' },
  ],
  analyserLinks: [
    { label: 'Header view', description: 'Browse a spoofed message’s header fields grouped by family.', section: 'headers', sampleId: 'spoofed-bank' },
    { label: 'Vendor notification headers', description: 'See vendor-specific fields in a cloud service notification.', section: 'headers', sampleId: 'm365-notification' },
  ],
}

export default chapter
