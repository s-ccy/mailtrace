import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch01',
  pathId: 'soc',
  number: 1,
  title: 'Anatomy of an Email Message',
  summary: 'Separate the SMTP envelope from the message content, identify the roles involved in mail handling and learn which parts of a reported email are evidence and which are claims.',
  audience: 'SOC analysts, incident responders and intermediate learners who will investigate reported emails.',
  difficulty: 'intermediate',
  estimatedMinutes: 30,
  introduction: [
    'Every phishing investigation starts with the same question: what exactly am I looking at? A reported email arrives in the SOC queue as a forwarded message, an `.eml` file, a screenshot or a block of pasted headers. Before you can judge whether it is malicious, you need a precise mental model of what an email message is, which components were created by the sender, which were added in transit, and which were added by your own infrastructure.',
    'This chapter dissects a message into its constituent parts: the SMTP envelope that steers delivery, the header section that carries metadata, and the body that carries content, possibly as a tree of MIME parts. It also introduces the actors defined in the Internet Mail Architecture (RFC 5598), because knowing *who* wrote each piece of data is the foundation of every later judgement about trust.',
    'Treat this chapter as the vocabulary lesson for the whole of Path C. The later chapters on headers, routing, SPF, DKIM and DMARC all assume you can say, for any given field, whether it was set by the author, by a sending system, by a relay in the middle, or by your receiving gateway.',
  ],
  objectives: [
    'Distinguish the SMTP envelope (MAIL FROM, RCPT TO) from the message header section and body.',
    'Name the main mail-handling roles (author, MUA, MSA, MTA, MDA, recipient) and describe what each typically adds to a message.',
    'Explain the structural rules of an RFC 5322 message: header fields, the empty line separator and the body.',
    'Classify common header fields as originator, destination, identification, trace or informational fields.',
    'Explain why the recipient list, the visible From address and the envelope sender can all legitimately differ.',
    'Choose an evidence format that preserves the original message for investigation.',
  ],
  prerequisites: [
    'Basic familiarity with email clients and email addresses.',
    'Path B chapters on SMTP and email infrastructure, or equivalent knowledge of how mail servers exchange messages.',
  ],
  sections: [
    {
      id: 'envelope-and-content',
      title: 'Envelope versus content',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'The most useful analogy for email is still the paper letter. The **envelope** carries the routing information that the postal service uses; the **letter** inside carries the letterhead, the salutation and the message. In email, the envelope is the information exchanged in the SMTP conversation between servers, and the content is the message itself, defined by RFC 5322.',
        },
        {
          type: 'paragraph',
          text: 'In SMTP (RFC 5321) the envelope consists of the reverse-path given in the `MAIL FROM` command and one or more forward-paths given in `RCPT TO` commands. These values decide where the message is delivered and where non-delivery reports are sent. They are not part of the message content and the recipient’s mail client normally never displays them.',
        },
        {
          type: 'paragraph',
          text: 'The content is everything transmitted after the `DATA` command: a header section, an empty line, and the body. The header section contains fields such as `From:`, `To:`, `Subject:` and `Date:`. These fields are what users see, and they are written by the sending software. Nothing in SMTP requires the `To:` header to match the `RCPT TO` recipients, or the `From:` header to match the `MAIL FROM` address.',
        },
        {
          type: 'callout',
          tone: 'standard',
          title: 'What the standards say',
          text: 'RFC 5321 defines the envelope and the SMTP transaction. RFC 5322 defines the message format. RFC 5321 section 2.3.1 explicitly distinguishes the envelope from the content, and RFC 5598 describes the overall architecture and the responsibilities of each actor.',
        },
        {
          type: 'paragraph',
          text: 'This separation has direct security consequences. Bcc recipients exist only in the envelope, which is why they do not appear in the headers other recipients receive. Mailing lists and forwarding services rewrite the envelope while leaving the visible headers largely intact. And an attacker can put any text in the `From:` header without changing the envelope at all, which is precisely the gap that DMARC alignment (covered in chapter 11) was designed to close.',
        },
        {
          type: 'table',
          caption: 'Envelope and content identities compared',
          headers: ['Identity', 'Where it lives', 'Who sets it', 'Used for'],
          rows: [
            ['Envelope sender (`MAIL FROM`)', 'SMTP transaction; later copied to `Return-Path:` at delivery', 'Sending system', 'Bounces, SPF evaluation'],
            ['Envelope recipients (`RCPT TO`)', 'SMTP transaction only', 'Sending system or relay', 'Actual delivery'],
            ['Header From (`From:`)', 'Message header section', 'Author’s client or sending application', 'What the user sees; DMARC identity'],
            ['Header recipients (`To:`, `Cc:`)', 'Message header section', 'Author’s client', 'Display and reply behaviour'],
            ['HELO/EHLO name', 'SMTP greeting; often recorded in `Received:`', 'Connecting server', 'Identifying the client host; SPF HELO check'],
          ],
        },
      ],
    },
    {
      id: 'mail-roles',
      title: 'Who touches a message: the mail-handling roles',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'RFC 5598 describes email in terms of roles rather than products. One piece of software may perform several roles, and one organisation may run many systems that each perform one role. Thinking in roles helps you attribute each header field to the system that most likely produced it.',
        },
        {
          type: 'list',
          items: [
            '**Author** — the person or process responsible for the content. The author is identified by the `From:` field.',
            '**Originator / Mail User Agent (MUA)** — the client that composes the message, such as a desktop mail client, a webmail interface or an application sending notifications. It typically writes `From`, `To`, `Subject`, `Date`, `Message-ID` and the MIME structure.',
            '**Mail Submission Agent (MSA)** — the server that accepts a message from an authenticated user, usually on port 587 or 465. It may add or fix `Date` and `Message-ID`, apply policy and often signs with DKIM.',
            '**Mail Transfer Agent (MTA)** — relays mail between systems over SMTP. Every MTA that handles the message should prepend a `Received:` trace field.',
            '**Mail Delivery Agent (MDA)** — places the message into the recipient’s mailbox and records the envelope sender in `Return-Path:`.',
            '**Receiver-side filters** — gateways and mailbox providers that evaluate SPF, DKIM and DMARC and record their conclusions in `Authentication-Results:` and vendor-specific fields.',
            '**Recipient** — the mailbox owner, who reads the message through another MUA.',
          ],
        },
        {
          type: 'diagram',
          title: 'Life of a message from author to recipient',
          description: 'A simplified sequence showing the roles a typical message passes through and what each role usually adds.',
          steps: [
            { label: 'Author composes in an MUA', detail: 'Creates From, To, Subject, Date, MIME body; may add Message-ID.' },
            { label: 'Submission to the MSA', detail: 'Authenticated submission; may add Message-ID, Date and a DKIM-Signature; prepends a Received field.' },
            { label: 'Outbound MTA', detail: 'Looks up the recipient domain’s MX records and opens an SMTP session; prepends Received.' },
            { label: 'Receiving border MTA / gateway', detail: 'Records the connecting IP in Received; evaluates SPF, DKIM and DMARC; adds Authentication-Results.' },
            { label: 'Internal relays and filters', detail: 'Each hop may prepend Received and vendor-specific X- fields.' },
            { label: 'MDA delivers to the mailbox', detail: 'Adds Return-Path (the envelope sender) and stores the message.' },
            { label: 'Recipient reads in an MUA', detail: 'Client displays a subset of headers; the full source remains available on request.' },
          ],
        },
        {
          type: 'callout',
          tone: 'simplification',
          title: 'Simplified model',
          text: 'Real deployments rarely look this tidy. A cloud mailbox provider may perform MSA, MTA, filtering and MDA roles in one platform; a security gateway may sit in front of it; and forwarding or mailing lists can insert additional administrative domains. Use the roles as a lens, not as a literal map of servers.',
        },
      ],
    },
    {
      id: 'message-structure',
      title: 'The structure of an RFC 5322 message',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'An Internet message is a sequence of lines of US-ASCII characters (RFC 6532 later permits UTF-8 in headers where both ends support it). It has two parts: the **header section** and an optional **body**, separated by a single empty line — that is, two consecutive CRLF sequences. Everything before the first empty line is header; everything after it is body.',
        },
        {
          type: 'paragraph',
          text: 'Each header field consists of a field name, a colon and a field body, for example `Subject: Quarterly report`. Field names are case-insensitive, so `subject:` and `SUBJECT:` refer to the same field. A long field body can be **folded** across several lines by inserting a line break before whitespace; a line that begins with a space or tab is a continuation of the previous field. Parsers **unfold** the field by removing those line breaks before interpreting it.',
        },
        {
          type: 'paragraph',
          text: 'RFC 5322 sets a hard limit of 998 characters per line (excluding CRLF) and recommends no more than 78. Lines that exceed these limits, header fields without a colon, or bare line-feed characters are all signs of a malformed message. Malformation is not proof of malice — badly written mailers exist — but attackers sometimes rely on parsers disagreeing about such edge cases, so note them.',
        },
        {
          type: 'paragraph',
          text: 'The order of header fields carries meaning. Trace fields such as `Received:` are **prepended** by each system that handles the message, so the topmost `Received:` was added last (closest to the recipient) and the lowest was added first (closest to the sender). Fields written by the author usually sit below the trace block. You will use this ordering heavily in chapters 6 and 7.',
        },
        {
          type: 'table',
          caption: 'RFC 5322 field groups and their investigative meaning',
          headers: ['Group', 'Examples', 'Investigative meaning'],
          rows: [
            ['Origination date', '`Date:`', 'When the originator says the message was composed. Mandatory, but freely chosen by the sender.'],
            ['Originator', '`From:`, `Sender:`, `Reply-To:`', 'Who claims to have written the message and where replies go. Mandatory From; others optional.'],
            ['Destination', '`To:`, `Cc:`, `Bcc:`', 'Intended visible recipients. Need not match the envelope.'],
            ['Identification', '`Message-ID:`, `In-Reply-To:`, `References:`', 'Unique identifier and threading. Useful for searching mail logs and spotting fake reply chains.'],
            ['Informational', '`Subject:`, `Comments:`, `Keywords:`', 'Human-readable descriptors; frequently abused for urgency.'],
            ['Trace', '`Received:`, `Return-Path:`', 'Added in transit and at delivery. Partially trustworthy depending on who added them.'],
            ['Resent', '`Resent-From:`, `Resent-Date:` …', 'Added when a user re-sends (re-introduces) a message.'],
            ['Extension fields', '`Authentication-Results:`, `DKIM-Signature:`, `MIME-Version:`, `List-Id:`', 'Defined in other RFCs; many are security-relevant.'],
          ],
        },
        {
          type: 'example',
          title: 'A complete synthetic message, annotated',
          text: 'The message below was delivered to a fictional organisation. Note the trace block at the top (added by receiving systems), the author-written fields in the middle, the empty line, and the MIME body.',
          code: [
            'Return-Path: <bounces+7731@mailer.fabrikam.example>',
            'Received: from mx1.contoso.example (mx1.contoso.example [192.0.2.25])',
            '        by mailbox01.contoso.example with ESMTPS id 4XkQ1;',
            '        Tue, 15 Dec 2026 09:14:07 +0000',
            'Authentication-Results: mx1.contoso.example;',
            '        spf=pass smtp.mailfrom=mailer.fabrikam.example;',
            '        dkim=pass header.d=fabrikam.example header.s=s2026;',
            '        dmarc=pass header.from=fabrikam.example',
            'Received: from out-3.mailer.fabrikam.example (out-3.mailer.fabrikam.example [198.51.100.40])',
            '        by mx1.contoso.example with ESMTPS id 9PzR7;',
            '        Tue, 15 Dec 2026 09:14:05 +0000',
            'DKIM-Signature: v=1; a=rsa-sha256; d=fabrikam.example; s=s2026; c=relaxed/relaxed;',
            '        h=from:to:subject:date:message-id; bh=...; b=...',
            'From: Fabrikam Accounts <accounts@fabrikam.example>',
            'To: Alex Morgan <alex.morgan@contoso.example>',
            'Subject: Invoice FAB-20931 for December',
            'Date: Tue, 15 Dec 2026 09:13:58 +0000',
            'Message-ID: <20261215091358.4471@fabrikam.example>',
            'MIME-Version: 1.0',
            'Content-Type: multipart/alternative; boundary="b1_7731"',
            '',
            '--b1_7731',
            'Content-Type: text/plain; charset=utf-8',
            '',
            'Please find your December invoice in the customer portal.',
            '--b1_7731',
            'Content-Type: text/html; charset=utf-8',
            '',
            '<p>Please find your December invoice in the customer portal.</p>',
            '--b1_7731--',
          ].join('\n'),
        },
        {
          type: 'paragraph',
          text: 'Reading from the bottom of the header section upwards: the author’s software wrote `Message-ID` through `Content-Type`; the sending domain signed the message with DKIM; the receiving gateway `mx1.contoso.example` accepted the connection from `198.51.100.40` and recorded the hop; it then evaluated authentication and wrote `Authentication-Results`; the internal mailbox server recorded the internal hop; and the delivery agent added `Return-Path` from the envelope sender. The envelope sender’s domain (`mailer.fabrikam.example`) differs from the header From domain (`fabrikam.example`), which is normal for bulk senders and is acceptable under relaxed DMARC alignment because both share the same organisational domain.',
        },
      ],
    },
    {
      id: 'body-and-mime',
      title: 'The body and the MIME tree',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Plain RFC 5322 bodies are just lines of text. Almost all modern mail uses **MIME** (RFC 2045–2049) to carry richer content: alternative plain-text and HTML versions, inline images, attachments and even entire embedded messages. MIME turns the body into a tree of parts, each with its own small header section (`Content-Type`, `Content-Transfer-Encoding`, `Content-Disposition`) followed by its content.',
        },
        {
          type: 'paragraph',
          text: 'For triage, the MIME tree answers practical questions: does the plain-text part say the same thing as the HTML part? Is there an attachment, and does its declared type match its file name? Is a second message embedded as `message/rfc822`? Chapter 2 covers MIME in depth; for now, remember that what the user sees in the client is a *rendering* of one or more parts, not the message itself.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Never render untrusted HTML to inspect it',
          text: 'Opening an HTML part in a browser can load remote images (confirming to the sender that the address is live), run active content in older clients or trigger downloads. Inspect HTML as text. MailTrace never injects email HTML into the page; it extracts links and text for you to examine.',
        },
      ],
    },
    {
      id: 'evidence-formats',
      title: 'Evidence: which copy of the message are you looking at?',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'An investigation is only as good as its evidence. The same email can reach the SOC in several forms, and each loses different information.',
        },
        {
          type: 'paragraph',
          text: 'An EML file generally represents one internet email message; an Outlook MSG file represents a message in Outlook’s own format. MBOX commonly stores multiple messages in one mailbox file. PST is an Outlook data file that can contain folders and messages; OST is an Outlook offline cache that may not contain everything on the server. These names describe containers or formats, not whether a message is trustworthy.',
        },
        {
          type: 'table',
          caption: 'Common submission formats and what they preserve',
          headers: ['Format', 'Preserves full headers?', 'Preserves original body bytes?', 'Notes'],
          rows: [
            ['Original `.eml` (RFC 5322 file) exported from the mailbox', 'Yes', 'Yes', 'Best evidence for most cases. Hash it on receipt.'],
            ['Forwarded as attachment (`message/rfc822`)', 'Usually', 'Usually', 'The outer message is the reporter’s; analyse the attached inner message.'],
            ['Forwarded inline', 'No', 'No', 'The client rewrites headers and body; useful only for the visible text.'],
            ['Outlook `.msg`', 'Often (transport headers property)', 'Partially', 'Compound file format; headers may be stored separately from the body.'],
            ['Pasted headers only', 'Yes, if copied completely', 'No', 'Enough for routing and authentication analysis, not for links or attachments.'],
            ['Screenshot', 'No', 'No', 'Useful for user context only; never sufficient for attribution.'],
          ],
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'Ask reporters to use the organisation’s report button or to forward the message **as an attachment**, never inline.',
            'Where you have mailbox access through approved tooling, retrieve the original from the server rather than relying on the reporter’s copy.',
            'Record a cryptographic hash (for example SHA-256) of the file as received, and store it read-only in the case record.',
            'Work on a copy. Never edit the evidence file, even to “tidy up” line endings.',
            'Note the chain of custody: who supplied it, when, how, and what you did with it.',
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Common practice',
          text: 'NIST SP 800-61 Rev. 3 frames incident response within the NIST Cybersecurity Framework 2.0. Evidence preservation is an organisational practice informed by that guidance and by local legal requirements rather than an email standard, so follow your own playbook for retention and handling.',
        },
      ],
    },
    {
      id: 'advanced-details',
      title: 'Advanced: edge cases that confuse parsers and analysts',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'Several structural details regularly cause disagreement between tools. Knowing them helps you explain why two products show different values for the “same” field.',
        },
        {
          type: 'list',
          items: [
            '**Duplicate singleton fields.** RFC 5322 allows `From`, `Subject`, `Date` and several others to appear at most once. A message with two `From:` fields is non-conformant; different clients may display different ones. Report duplicates as a finding rather than choosing one silently.',
            '**Multiple mailboxes in From.** RFC 5322 permits more than one author in `From:`, but then a `Sender:` field is mandatory. DMARC (RFC 9989, section 5.3.1) cannot be evaluated normally when there is not exactly one author domain, and section 11.5 warns that attackers can exploit this; many receivers simply reject such messages.',
            '**Bare LF and mixed line endings.** SMTP requires CRLF. Messages saved on Unix systems often use LF only. Tools normalise differently, which can change DKIM body hashes if the original is not preserved.',
            '**Header-body separator ambiguity.** A line containing only whitespace is *not* an empty line according to the grammar, but some parsers treat it as one. Attackers have used such ambiguities to hide headers from one system while another sees them.',
            '**8-bit and UTF-8 headers.** RFC 6532 allows UTF-8 in header fields for internationalised email (with the SMTPUTF8 extension from RFC 6531). Legacy messages instead use RFC 2047 encoded words. Both must be decoded before display — and both can hide look-alike characters.',
            '**Obsolete syntax.** RFC 5322 section 4 defines obsolete forms that receivers must accept but senders must not generate, such as whitespace before the colon. Their presence can fingerprint unusual mailers.',
          ],
        },
        {
          type: 'paragraph',
          text: 'When tools disagree, return to the raw bytes. MailTrace’s Raw view shows the source as received so you can verify what a parser concluded.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'Envelope sender', definition: 'The reverse-path given in the SMTP `MAIL FROM` command; it receives bounces and is the identity SPF checks. Recorded at delivery as `Return-Path:`.', glossaryId: 'envelope-sender' },
    { term: 'Header From', definition: 'The `From:` header field identifying the author; the address the user sees and the identity DMARC protects.', glossaryId: 'header-from' },
    { term: 'Return-Path', definition: 'A trace field added by the final delivery system containing the envelope sender address.', glossaryId: 'return-path' },
    { term: 'MUA', definition: 'Mail User Agent: the client software used to compose or read mail.' },
    { term: 'MTA', definition: 'Mail Transfer Agent: a server that relays messages using SMTP.', glossaryId: 'mta' },
    { term: 'SMTP', definition: 'Simple Mail Transfer Protocol (RFC 5321), used to submit and relay email between systems.', glossaryId: 'smtp' },
    { term: 'MIME', definition: 'Multipurpose Internet Mail Extensions (RFC 2045–2049): the conventions that allow multipart bodies, non-ASCII text and attachments.', glossaryId: 'mime' },
    { term: 'Message-ID', definition: 'A globally unique identifier for a specific message, normally created by the originating system.', glossaryId: 'message-id' },
    { term: 'Received header', definition: 'A trace field prepended by each system that relays the message, recording where it came from, who received it and when.', glossaryId: 'received-header' },
  ],
  misconceptions: [
    {
      misconception: 'The `From:` address shows who actually sent the email.',
      correction: 'The `From:` field is text written by the sending software and can contain any address. Only authentication results from your own trusted infrastructure, interpreted with DMARC alignment, tell you whether the From domain authorised the message.',
    },
    {
      misconception: 'If my address is not in the `To:` or `Cc:` field, the message must have been misdirected or malicious.',
      correction: 'Delivery is driven by the envelope recipients (`RCPT TO`), not by the visible headers. Bcc, mailing lists, aliases and forwarding all deliver mail to addresses that never appear in `To:`.',
    },
    {
      misconception: 'A screenshot of the email is enough evidence for an investigation.',
      correction: 'Screenshots lose all header, routing, authentication and link-destination data. Obtain the original message as an `.eml` file or as a forwarded attachment.',
    },
    {
      misconception: 'All header fields are added by the sender.',
      correction: 'Trace and authentication fields are added in transit and at delivery. Distinguishing fields added by your own systems from fields supplied by the sender is the core skill covered in chapter 8.',
    },
  ],
  exercise: {
    title: 'Label the parts of a message',
    scenario: 'A user reports an invoice email that looks legitimate. You receive the original as an `.eml` file. Before running any automated analysis you want to annotate the message manually so that you can check the tool’s conclusions.',
    tasks: [
      'Load the legitimate corporate sample into the analyser and open the Raw view.',
      'Locate the empty line separating the header section from the body.',
      'Mark each header field as author-written, added in transit, or added by the receiving organisation.',
      'Identify the envelope sender (via `Return-Path`) and the header From address. Do their domains match exactly, share an organisational domain, or differ completely?',
      'Find the MIME structure: how many parts are there and what types are they?',
    ],
    solution: [
      'The header section ends at the first line that is completely empty; everything after it is the body.',
      'Fields such as `From`, `To`, `Subject`, `Date`, `Message-ID`, `MIME-Version` and `Content-Type` are author-side. `DKIM-Signature` is added by the sending domain’s infrastructure. `Received` fields are added by each relay; the topmost ones were added by the receiving organisation. `Authentication-Results` and `Return-Path` are added by receiving systems.',
      'Compare the domain in `Return-Path` with the domain in `From`. A different subdomain of the same organisational domain is common for legitimate bulk mail; a completely unrelated domain deserves closer attention in later chapters.',
      'The MIME tree is shown in the analyser overview; count leaf parts and note whether any are attachments.',
      'Check that your manual labels agree with the analyser’s Headers and Overview sections. Where they disagree, look again at the raw source.',
    ],
    analyserLink: {
      label: 'Open the legitimate corporate sample',
      description: 'Inspect the raw source and header ordering of a well-formed business message.',
      section: 'raw',
      sampleId: 'legitimate-corporate',
    },
  },
  quiz: [
    {
      id: 'soc-ch01-q1',
      question: 'Which value determines where a message is actually delivered?',
      options: [
        { id: 'a', text: 'The addresses in the `To:` header field', correct: false, explanation: 'The `To:` field is display information written by the sender. It need not match the real recipients.' },
        { id: 'b', text: 'The addresses given in SMTP `RCPT TO` commands', correct: true, explanation: 'Correct. Envelope recipients supplied in `RCPT TO` drive delivery; that is how Bcc and list delivery work.' },
        { id: 'c', text: 'The address in the `Reply-To:` header field', correct: false, explanation: '`Reply-To:` only affects where the recipient’s replies are addressed.' },
        { id: 'd', text: 'The address in the `Return-Path:` header field', correct: false, explanation: '`Return-Path:` records the envelope sender, which receives bounces; it is not the recipient.' },
      ],
    },
    {
      id: 'soc-ch01-q2',
      question: 'What separates the header section of an RFC 5322 message from its body?',
      options: [
        { id: 'a', text: 'The `MIME-Version:` header field', correct: false, explanation: '`MIME-Version:` is an ordinary header field; it does not mark the end of the header section.' },
        { id: 'b', text: 'A line containing only a full stop', correct: false, explanation: 'A lone full stop ends the SMTP `DATA` phase; it is part of the transport, not the message structure.' },
        { id: 'c', text: 'The first completely empty line', correct: true, explanation: 'Correct. The header section ends at the first empty line (CRLF CRLF); the body follows.' },
        { id: 'd', text: 'The first MIME boundary line', correct: false, explanation: 'MIME boundaries appear inside the body to separate parts.' },
      ],
    },
    {
      id: 'soc-ch01-q3',
      question: 'Which system normally adds the `Return-Path:` field?',
      options: [
        { id: 'a', text: 'The author’s mail client when composing the message', correct: false, explanation: 'Clients should not add `Return-Path:`; any copy added by a sender is meaningless and should be replaced at delivery.' },
        { id: 'b', text: 'The final delivery system, using the envelope sender', correct: true, explanation: 'Correct. RFC 5321 specifies that the delivering SMTP server records the reverse-path in `Return-Path:`.' },
        { id: 'c', text: 'Every relay that handles the message', correct: false, explanation: 'Relays add `Received:` fields. `Return-Path:` is added once at final delivery.' },
        { id: 'd', text: 'The DMARC evaluator', correct: false, explanation: 'DMARC results are recorded in `Authentication-Results:`, not `Return-Path:`.' },
      ],
    },
    {
      id: 'soc-ch01-q4',
      question: 'Trace fields such as `Received:` are prepended. What does that mean when you read the header section from top to bottom?',
      options: [
        { id: 'a', text: 'The top `Received:` field is the oldest hop, nearest the sender', correct: false, explanation: 'Because each system adds its field above the existing ones, the oldest hop is at the bottom.' },
        { id: 'b', text: 'The top `Received:` field is the most recent hop, nearest the recipient', correct: true, explanation: 'Correct. The last system to handle the message adds the topmost trace field.' },
        { id: 'c', text: 'The order is arbitrary and carries no meaning', correct: false, explanation: 'Order matters; it is how analysts reconstruct the route.' },
        { id: 'd', text: 'Received fields are always grouped after the author fields', correct: false, explanation: 'They normally appear above author fields precisely because they are prepended later.' },
      ],
    },
    {
      id: 'soc-ch01-q5',
      question: 'A user forwards a suspicious email to the SOC inline (not as an attachment). What is the main problem?',
      options: [
        { id: 'a', text: 'The original headers and body bytes are replaced by the forwarding user’s message', correct: true, explanation: 'Correct. Inline forwarding creates a new message; the original routing and authentication headers are lost.' },
        { id: 'b', text: 'Inline forwarding executes the original attachments', correct: false, explanation: 'Forwarding does not execute attachments; the concern is loss of evidence.' },
        { id: 'c', text: 'Inline forwarding automatically marks the message as safe', correct: false, explanation: 'There is no such behaviour; this is not a reason to avoid inline forwarding.' },
        { id: 'd', text: 'There is no problem; inline and attachment forwarding preserve the same data', correct: false, explanation: 'They differ substantially. Attachment forwarding preserves the original message as `message/rfc822`.' },
      ],
    },
    {
      id: 'soc-ch01-q6',
      question: 'A message has `MAIL FROM:<bounce@news.fabrikam.example>` and `From: Fabrikam <hello@fabrikam.example>`. What is the best interpretation?',
      options: [
        { id: 'a', text: 'It is definitely spoofed, because the two addresses differ', correct: false, explanation: 'Different envelope and header identities are normal, particularly for bulk mail services that handle bounces.' },
        { id: 'b', text: 'It is definitely legitimate, because both domains end in fabrikam.example', correct: false, explanation: 'Matching names alone prove nothing; you still need trusted authentication results.' },
        { id: 'c', text: 'The difference is common and not suspicious in itself; authentication and alignment must be checked', correct: true, explanation: 'Correct. Both share an organisational domain, which can satisfy relaxed DMARC alignment, but you must confirm results from your own infrastructure.' },
        { id: 'd', text: 'The envelope sender is what the user sees in their client', correct: false, explanation: 'Users see the header From; the envelope sender is normally hidden.' },
      ],
    },
  ],
  summaryPoints: [
    'An email has an SMTP envelope (MAIL FROM, RCPT TO) and content (header section plus body); they are independent.',
    'The header section ends at the first empty line. Field names are case-insensitive and long fields may be folded.',
    'Trace fields are prepended: read Received fields from the bottom up to follow the route.',
    'Different systems add different fields. Attributing each field to its author is the basis of trust decisions.',
    'MIME turns the body into a tree of parts; what the client displays is only a rendering.',
    'Collect the original message (`.eml` or attachment-forward), hash it, and work on a copy.',
  ],
  references: [
    { title: 'RFC 5322 – Internet Message Format', url: 'https://www.rfc-editor.org/rfc/rfc5322.html', publisher: 'RFC Editor', note: 'Message structure, header field syntax and field definitions.' },
    { title: 'RFC 5321 – Simple Mail Transfer Protocol', url: 'https://www.rfc-editor.org/rfc/rfc5321.html', publisher: 'RFC Editor', note: 'Envelope, SMTP transaction, Received and Return-Path trace fields.' },
    { title: 'RFC 5598 – Internet Mail Architecture', url: 'https://www.rfc-editor.org/rfc/rfc5598.html', publisher: 'RFC Editor', note: 'Roles (MUA, MSA, MTA, MDA) and administrative domains.' },
    { title: 'RFC 2045 – MIME Part One: Format of Internet Message Bodies', url: 'https://www.rfc-editor.org/rfc/rfc2045.html', publisher: 'RFC Editor' },
    { title: 'NIST SP 800-61 Rev. 3 – Incident Response Recommendations and Considerations for Cybersecurity Risk Management', url: 'https://csrc.nist.gov/pubs/sp/800/61/r3/final', publisher: 'NIST', note: 'Current incident response guidance aligned with CSF 2.0.' },
  ],
  analyserLinks: [
    { label: 'Message overview', description: 'See the parsed structure, identities and MIME parts of a legitimate message.', section: 'overview', sampleId: 'legitimate-corporate' },
    { label: 'Raw source', description: 'Inspect the original bytes, the header/body separator and header ordering.', section: 'raw', sampleId: 'legitimate-corporate' },
  ],
}

export default chapter
