import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch05',
  pathId: 'soc',
  number: 5,
  title: 'SMTP Communication and Mail Relaying',
  summary: 'Follow an SMTP transaction step by step, understand submission, relaying and MX routing, and connect each protocol step to the evidence it leaves in headers and logs.',
  audience: 'SOC analysts and email investigators who need to interpret mail logs, bounces and relay behaviour.',
  difficulty: 'intermediate',
  estimatedMinutes: 35,
  introduction: [
    'Every header you examine was produced by an SMTP conversation. When you understand that conversation — who connects to whom, what each command asserts, what the server replies and what it writes down afterwards — header analysis stops being pattern-matching and becomes reasoning.',
    'This chapter walks through an SMTP transaction, explains the difference between message submission and relaying, shows how a sending server chooses the next hop using MX records, and covers reply codes, bounces and transport security. Each topic ends with the investigative question it helps you answer.',
  ],
  objectives: [
    'Describe each step of an SMTP transaction and the role of EHLO, MAIL FROM, RCPT TO and DATA.',
    'Distinguish message submission (ports 587 and 465) from relay between MTAs (port 25).',
    'Explain MX-based next-hop selection, including preference values, implicit MX and null MX.',
    'Interpret SMTP reply codes and enhanced status codes in logs and bounce messages.',
    'Explain open relays, smart hosts and why relaying matters for attribution.',
    'Describe opportunistic STARTTLS, MTA-STS and DANE and what the `with` clause of a Received field reveals about them.',
  ],
  prerequisites: [
    'Chapter 1 – Anatomy of an Email Message.',
    'Path B chapters on DNS and SMTP, or equivalent understanding of DNS records and TCP ports.',
  ],
  sections: [
    {
      id: 'smtp-transaction',
      title: 'An SMTP transaction, step by step',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'SMTP (RFC 5321) is a text-based, command-and-reply protocol over TCP. The client (the sending system) issues commands; the server replies with a three-digit code and text. A single connection can carry several messages, and each message is one **mail transaction**.',
        },
        {
          type: 'diagram',
          title: 'The SMTP conversation',
          description: 'The sequence of commands and replies in a typical relay transaction between two MTAs.',
          steps: [
            { label: 'TCP connection to port 25', detail: 'The client connects to the server’s IP address. The server sees the client’s IP — the one fact the client cannot forge at this layer.' },
            { label: 'Server greeting: 220', detail: 'The server announces itself and its readiness.' },
            { label: 'Client: EHLO client-name', detail: 'The client names itself. The server lists supported extensions such as STARTTLS, SIZE, 8BITMIME, SMTPUTF8 and AUTH.' },
            { label: 'Optional STARTTLS, then EHLO again', detail: 'Upgrades the connection to TLS and restarts the session state.' },
            { label: 'MAIL FROM:<reverse-path>', detail: 'Starts the transaction and sets the envelope sender (bounce address).' },
            { label: 'RCPT TO:<forward-path> (one or more)', detail: 'Each recipient is accepted (250) or refused (4xx/5xx) individually.' },
            { label: 'DATA, then 354', detail: 'The server invites the message content.' },
            { label: 'Message content, ended by a line with a single full stop', detail: 'Headers, empty line and body. Lines beginning with a full stop are escaped by doubling it.' },
            { label: 'Server: 250 queued', detail: 'The server has taken responsibility for delivery and will add its Received field.' },
            { label: 'QUIT, 221', detail: 'The session ends.' },
          ],
        },
        {
          type: 'example',
          title: 'A synthetic SMTP session between two MTAs',
          text: 'Lines prefixed `S:` are sent by the server and `C:` by the client. The server is the receiving gateway for `contoso.example`; the client is the outbound relay for `fabrikam.example`. Note that the server learns the client IP from the TCP connection, not from anything the client says.',
          code: [
            'S: 220 mx1.contoso.example ESMTP ready',
            'C: EHLO out-3.mailer.fabrikam.example',
            'S: 250-mx1.contoso.example Hello out-3.mailer.fabrikam.example [198.51.100.40]',
            'S: 250-SIZE 52428800',
            'S: 250-8BITMIME',
            'S: 250-STARTTLS',
            'S: 250 SMTPUTF8',
            'C: STARTTLS',
            'S: 220 2.0.0 Ready to start TLS',
            '   (TLS handshake; the client sends EHLO again over the encrypted channel)',
            'C: MAIL FROM:<bounces+7731@mailer.fabrikam.example> SIZE=14210',
            'S: 250 2.1.0 Sender OK',
            'C: RCPT TO:<alex.morgan@contoso.example>',
            'S: 250 2.1.5 Recipient OK',
            'C: RCPT TO:<former.employee@contoso.example>',
            'S: 550 5.1.1 User unknown',
            'C: DATA',
            'S: 354 Start mail input; end with <CRLF>.<CRLF>',
            'C: (header section, empty line, body)',
            'C: .',
            'S: 250 2.0.0 Ok: queued as 9PzR7',
            'C: QUIT',
            'S: 221 2.0.0 Bye',
          ].join('\n'),
        },
        {
          type: 'paragraph',
          text: 'After accepting the message, the server prepends a `Received` field that typically records the EHLO name the client gave, the client’s actual IP address (and perhaps its reverse DNS name), its own name, the protocol (`ESMTPS` because TLS was used), its queue ID `9PzR7` and the time. The queue ID connects the header to the server’s own logs — an important pivot when you have access to them.',
        },
      ],
    },
    {
      id: 'what-is-asserted',
      title: 'What each step asserts — and what can be faked',
      level: 'core',
      blocks: [
        {
          type: 'table',
          caption: 'SMTP values and their reliability from the receiver’s perspective',
          headers: ['Value', 'Source', 'Can the client choose it freely?', 'Evidence left behind'],
          rows: [
            ['Client IP address', 'TCP connection', 'No (for a completed TCP handshake)', 'Recorded by the receiving server in Received and logs'],
            ['EHLO/HELO name', 'Client command', 'Yes', 'Recorded in Received; SPF can check it'],
            ['MAIL FROM (envelope sender)', 'Client command', 'Yes, subject to SPF and server policy', 'Return-Path at delivery; `smtp.mailfrom` in Authentication-Results'],
            ['RCPT TO (envelope recipients)', 'Client command', 'Yes, subject to acceptance', 'Logs; sometimes the `for` clause of Received'],
            ['Message headers (From, Date…)', 'DATA content', 'Yes', 'The message itself'],
            ['AUTH identity', 'SMTP AUTH (submission)', 'Only with valid credentials', 'Submission server logs; sometimes `ESMTPA`/`ESMTPSA` in Received'],
          ],
        },
        {
          type: 'callout',
          tone: 'standard',
          title: 'The anchor of trust',
          text: 'The only value a receiving server knows independently is the IP address of the client that connected to it. Everything else in the session is a claim. This is why SPF checks that IP against the claimed domain, and why the Received field written by *your* border server is the anchor for route analysis.',
        },
      ],
    },
    {
      id: 'submission-vs-relay',
      title: 'Submission versus relay',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'RFC 6409 separates **message submission** — a user’s client handing a new message to its own provider — from **message relay** between MTAs. Submission normally uses port 587 with STARTTLS or port 465 with implicit TLS (RFC 8314 recommends implicit TLS for submission), and requires authentication. Relay between organisations uses port 25, usually without client authentication, because the receiving MTA accepts mail *for its own domains* from anyone.',
        },
        {
          type: 'list',
          items: [
            '**Submission servers** authenticate the user and may enforce that the From address belongs to that user. They often add a DKIM signature and may record the client IP in the first Received field, or deliberately omit it for privacy.',
            '**Inbound MTAs** accept mail for local recipients from any client, then apply filtering and authentication checks.',
            '**Outbound MTAs and smart hosts** relay mail on behalf of internal systems. A smart host is a designated relay that all outbound mail passes through.',
            '**Open relays** accept mail from anyone for any destination. They were widely abused for spam and are now rare, but misconfigured internal relays and application servers can still behave like one inside an organisation.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Investigative value: the first `Received` field written by a sender’s submission server often reveals whether the message was sent from a webmail interface, a desktop client or an API, and sometimes the client IP. When a legitimate account is compromised, comparing that origin with the user’s normal behaviour is one of the strongest available signals.',
        },
      ],
    },
    {
      id: 'mx-routing',
      title: 'Choosing the next hop: MX records',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'To deliver to `alex.morgan@contoso.example`, a sending MTA looks up the MX records for `contoso.example`. Each MX record has a preference value; lower numbers are tried first, and records with equal preference are tried in random order to spread load. If there are no MX records at all, RFC 5321 says to treat the domain’s own address records (A/AAAA) as an **implicit MX**. A **null MX** (RFC 7505) — a single MX record with preference 0 and target `.` — explicitly declares that the domain accepts no mail.',
        },
        {
          type: 'code',
          language: 'text',
          caption: 'Synthetic MX records for contoso.example',
          code: [
            'contoso.example.   3600  IN  MX  10  mx1.contoso.example.',
            'contoso.example.   3600  IN  MX  10  mx2.contoso.example.',
            'contoso.example.   3600  IN  MX  50  backup-mx.provider.example.',
            'mx1.contoso.example.  IN  A   192.0.2.25',
            'mx2.contoso.example.  IN  A   192.0.2.26',
          ].join('\n'),
        },
        {
          type: 'paragraph',
          text: 'Investigative value: the MX records tell you where *legitimate* inbound mail should arrive. If your boundary Received field shows a message arriving at a host that is not one of your MX targets (for example a mailbox provider’s direct endpoint), the sender may have bypassed your gateway. Many cloud platforms allow administrators to restrict inbound connections to the gateway for this reason.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Backup MX hosts',
          text: 'Lower-priority MX hosts are legitimate but are sometimes less strictly filtered. Senders of unwanted mail have historically targeted them. If messages frequently arrive via a backup MX while the primary is healthy, that is worth reviewing.',
        },
      ],
    },
    {
      id: 'reply-codes',
      title: 'Reply codes, bounces and delivery status',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'SMTP replies start with a three-digit code. The first digit is the most important: `2` success, `3` intermediate (send more data), `4` temporary failure (try again later), `5` permanent failure. RFC 3463 adds **enhanced status codes** such as `5.7.1`, where the first number repeats the class, the second identifies the subject (`1` addressing, `7` security or policy) and the third the detail.',
        },
        {
          type: 'table',
          caption: 'Reply codes commonly seen in investigations',
          headers: ['Code', 'Typical meaning', 'Investigative relevance'],
          rows: [
            ['`250`', 'Requested action completed', 'The server accepted responsibility.'],
            ['`354`', 'Start mail input', 'Server ready for content after DATA.'],
            ['`421` / `451`', 'Service unavailable / local error, try later', 'Greylisting or overload; legitimate senders retry, some bulk tools do not.'],
            ['`550 5.1.1`', 'Mailbox does not exist', 'Bursts of these can indicate directory harvesting.'],
            ['`550 5.7.x` / `554 5.7.x`', 'Rejected for policy or security reasons', 'Often SPF, DMARC or reputation enforcement; text varies by product.'],
            ['`530 5.7.0`', 'Authentication required', 'Seen on submission ports.'],
            ['`535 5.7.8`', 'Authentication credentials invalid', 'Repeated failures on submission may indicate password-guessing against mail accounts.'],
          ],
        },
        {
          type: 'paragraph',
          text: 'When a server accepts a message but cannot deliver it later, it sends a **delivery status notification** (DSN, RFC 3464) to the envelope sender using a null reverse-path (`MAIL FROM:<>`). If attackers forge your domain as the envelope sender, your users receive bounces for messages they never sent — **backscatter**. A sudden wave of bounces is therefore an indicator that someone is spoofing your domain elsewhere, and DMARC aggregate reports can confirm it.',
        },
      ],
    },
    {
      id: 'transport-security',
      title: 'Transport security between MTAs',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'SMTP relay began as plaintext. **STARTTLS** (RFC 3207) lets a client upgrade a connection to TLS after the server advertises support. Between MTAs it is usually **opportunistic**: if TLS fails or is not offered, the client may fall back to plaintext, and certificates are often not validated. An active network attacker can strip the STARTTLS offer.',
        },
        {
          type: 'list',
          items: [
            '**MTA-STS** (RFC 8461) lets a domain publish, over HTTPS, a policy requiring senders to use validated TLS when delivering to its MX hosts.',
            '**DANE for SMTP** (RFC 7672) uses DNSSEC-signed TLSA records to pin the MX hosts’ certificates.',
            '**TLS reporting** lets domains receive reports of TLS failures from senders.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Investigative value: the `with` clause of a Received field often says `ESMTPS` when TLS was used (RFC 3848 registers ESMTPS, ESMTPA and ESMTPSA). Some servers add the TLS version and cipher in a comment. Transport encryption protects the message *in transit between those two hosts*; it says nothing about the sender’s identity or the message’s content.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'TLS is not authentication of the sender',
          text: 'A phishing message delivered over TLS is still phishing. TLS between MTAs confirms only that the hop was encrypted, and with opportunistic TLS not even which server was at the other end.',
        },
      ],
    },
    {
      id: 'advanced-smtp-details',
      title: 'Advanced: protocol details with forensic consequences',
      level: 'advanced',
      blocks: [
        {
          type: 'list',
          items: [
            '**Pipelining.** With the PIPELINING extension, clients send several commands without waiting for each reply. Logs then show commands and replies interleaved; this is normal.',
            '**Dot-stuffing and end-of-data.** The content ends with `CRLF.CRLF`. Implementations that accept other line endings (bare LF) as end-of-data have been the subject of “SMTP smuggling” research, where one server’s view of where a message ends differs from another’s, allowing a second message to be injected with the first server’s authentication. Patched servers reject such sequences. In evidence, unexplained authenticated messages from a provider’s shared infrastructure may warrant checking for this class of issue.',
            '**Multiple recipients in one transaction.** A single DATA phase can deliver to many recipients. The same Message-ID and queue ID then appear in many mailboxes — useful for scoping.',
            '**Queue IDs and retries.** A temporarily failed message is retried from the sender’s queue, sometimes for days. Large gaps between Date and the receiving Received timestamp can be explained by retries (chapter 7).',
            '**SMTPUTF8 and 8BITMIME.** These extensions allow UTF-8 addresses and 8-bit content. If a server downgrades content for a non-supporting next hop, encodings may change and DKIM body hashes can break.',
            '**LMTP.** Local Mail Transfer Protocol is often used between an MTA and the mailbox store. Received fields may show `with LMTP` for the final internal hop.',
          ],
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'SMTP', definition: 'Simple Mail Transfer Protocol (RFC 5321): the command-and-reply protocol used to submit and relay mail.', glossaryId: 'smtp' },
    { term: 'HELO/EHLO', definition: 'The SMTP greeting command in which the client names itself; the name is a claim and is recorded in Received fields.', glossaryId: 'helo' },
    { term: 'MX record', definition: 'A DNS record naming the host(s) that accept mail for a domain, with preference values.', glossaryId: 'mx-record' },
    { term: 'MTA', definition: 'Mail Transfer Agent: a server that relays messages between systems.', glossaryId: 'mta' },
    { term: 'Envelope sender', definition: 'The reverse-path in MAIL FROM; receives bounces and is checked by SPF.', glossaryId: 'envelope-sender' },
    { term: 'Delivery status notification (DSN)', definition: 'A bounce or delivery report sent to the envelope sender with a null reverse-path (RFC 3464).' },
    { term: 'STARTTLS', definition: 'An SMTP extension (RFC 3207) that upgrades a session to TLS; opportunistic between MTAs unless enforced by MTA-STS or DANE.', glossaryId: 'tls' },
    { term: 'Open relay', definition: 'An MTA that relays mail from any client to any destination; a historical source of spam abuse.' },
  ],
  misconceptions: [
    {
      misconception: 'The EHLO name in a Received field identifies the sending server.',
      correction: 'The EHLO name is chosen by the client. The IP address recorded by your server is reliable; the name is a claim to compare with reverse DNS and SPF.',
    },
    {
      misconception: 'If a message was delivered over TLS, it came from a legitimate sender.',
      correction: 'TLS protects the hop from eavesdropping. It does not authenticate the message author, and opportunistic TLS often does not even verify the server certificate.',
    },
    {
      misconception: 'A 250 reply after DATA means the message reached the recipient’s inbox.',
      correction: '250 means that server accepted responsibility. The message may still be relayed further, filtered to junk, quarantined or bounced later.',
    },
    {
      misconception: 'Receiving bounces for messages you never sent means your account has been hacked.',
      correction: 'Backscatter is usually caused by someone forging your address as the envelope sender elsewhere. Investigate, but check DMARC reports before assuming account compromise.',
    },
  ],
  exercise: {
    title: 'Connect an SMTP session to the headers it produced',
    scenario: 'You have the gateway log excerpt shown in the example in this chapter and the corresponding delivered message. A colleague wants to know which values in the message’s headers can be trusted.',
    tasks: [
      'From the session, list the client IP, the EHLO name, the envelope sender, the accepted recipient(s) and the queue ID.',
      'Explain why the second recipient was not delivered.',
      'Predict what the receiving server’s Received field will contain, including the `with` value.',
      'Classify each value as independently known by the receiver or claimed by the client.',
      'Open the multi-hop-routing sample and find the boundary Received field; identify the same categories of information.',
    ],
    solution: [
      'Client IP `198.51.100.40`; EHLO `out-3.mailer.fabrikam.example`; envelope sender `bounces+7731@mailer.fabrikam.example`; accepted recipient `alex.morgan@contoso.example`; queue ID `9PzR7`.',
      'The server rejected `former.employee@contoso.example` with `550 5.1.1` — the mailbox does not exist. Other recipients in the same transaction were unaffected.',
      'Something like `Received: from out-3.mailer.fabrikam.example (out-3.mailer.fabrikam.example [198.51.100.40]) by mx1.contoso.example with ESMTPS id 9PzR7 for <alex.morgan@contoso.example>; <date>` — the exact layout varies by product.',
      'Only the client IP (and the server’s own name, time and queue ID) are known independently. The EHLO name, envelope sender and message headers are client claims, partially checkable via SPF and DKIM.',
      'In the sample, the boundary Received field is the one written by the receiving organisation’s border host; its bracketed IP is the reliable connecting address.',
    ],
    analyserLink: {
      label: 'Open the multi-hop routing sample',
      description: 'Locate the boundary hop and compare claimed and observed values.',
      section: 'routing',
      sampleId: 'multi-hop-routing',
    },
  },
  quiz: [
    {
      id: 'soc-ch05-q1',
      question: 'Which value in an SMTP session can the receiving server rely on without trusting the client?',
      options: [
        { id: 'a', text: 'The EHLO hostname', correct: false, explanation: 'The client chooses the EHLO name freely.' },
        { id: 'b', text: 'The MAIL FROM address', correct: false, explanation: 'The envelope sender is a claim; SPF exists to check it.' },
        { id: 'c', text: 'The IP address of the connecting client', correct: true, explanation: 'Correct. It comes from the completed TCP connection, not from a command.' },
        { id: 'd', text: 'The From header in the message content', correct: false, explanation: 'Header content is written entirely by the sender.' },
      ],
    },
    {
      id: 'soc-ch05-q2',
      question: 'A domain publishes two MX records with preference 10 and one with preference 50. How does a sending MTA use them?',
      options: [
        { id: 'a', text: 'It tries the preference-50 host first because higher is better', correct: false, explanation: 'Lower preference values are tried first.' },
        { id: 'b', text: 'It tries the two preference-10 hosts first (in random order), then the preference-50 host', correct: true, explanation: 'Correct. Equal preferences are load-balanced; higher values are fall-backs.' },
        { id: 'c', text: 'It sends a copy of the message to all three hosts', correct: false, explanation: 'Only one successful delivery is needed; MX records are alternatives.' },
        { id: 'd', text: 'It ignores MX records and uses the domain’s A record', correct: false, explanation: 'The A/AAAA fall-back (implicit MX) applies only when no MX records exist.' },
      ],
    },
    {
      id: 'soc-ch05-q3',
      question: 'What does the enhanced status code `5.7.1` in a rejection most likely indicate?',
      options: [
        { id: 'a', text: 'A temporary network problem', correct: false, explanation: 'The leading 5 indicates a permanent failure, not a temporary one.' },
        { id: 'b', text: 'The mailbox is full', correct: false, explanation: 'Mailbox-full conditions use subject 2 (mailbox status), e.g. x.2.2.' },
        { id: 'c', text: 'A permanent rejection for security or policy reasons', correct: true, explanation: 'Correct. Class 5 is permanent and subject 7 relates to security or policy.' },
        { id: 'd', text: 'The message was accepted and queued', correct: false, explanation: 'Acceptance uses 2.x.x codes.' },
      ],
    },
    {
      id: 'soc-ch05-q4',
      question: 'Users report many bounce messages for emails they never sent. What is the most likely explanation?',
      options: [
        { id: 'a', text: 'Their mailbox has definitely been compromised', correct: false, explanation: 'Possible but not the most likely explanation; check for backscatter first.' },
        { id: 'b', text: 'Someone is forging their domain as the envelope sender elsewhere, causing backscatter', correct: true, explanation: 'Correct. Bounces go to the envelope sender, which spammers can forge. DMARC reports help confirm this.' },
        { id: 'c', text: 'Their MX records are misconfigured', correct: false, explanation: 'MX records affect inbound delivery, not bounces for outbound messages they did not send.' },
        { id: 'd', text: 'TLS is failing on their server', correct: false, explanation: 'TLS failures do not generate bounces for messages never sent.' },
      ],
    },
    {
      id: 'soc-ch05-q5',
      question: 'Which statement about STARTTLS between MTAs is accurate?',
      options: [
        { id: 'a', text: 'It guarantees the identity of the message author', correct: false, explanation: 'TLS protects the connection, not authorship.' },
        { id: 'b', text: 'It is usually opportunistic unless the receiving domain enforces it with MTA-STS or DANE', correct: true, explanation: 'Correct. Without such policies, clients may fall back to plaintext and often do not validate certificates.' },
        { id: 'c', text: 'It encrypts the message end-to-end until the recipient reads it', correct: false, explanation: 'TLS protects individual hops; the message is stored unencrypted on each server.' },
        { id: 'd', text: 'It is only used on port 465', correct: false, explanation: 'Port 465 uses implicit TLS; STARTTLS is used on ports 25 and 587.' },
      ],
    },
    {
      id: 'soc-ch05-q6',
      question: 'Why is the queue ID recorded in a Received field useful?',
      options: [
        { id: 'a', text: 'It is a cryptographic proof of delivery', correct: false, explanation: 'Queue IDs are local identifiers with no cryptographic meaning.' },
        { id: 'b', text: 'It links the header to that server’s own logs for the transaction', correct: true, explanation: 'Correct. With log access, the queue ID lets you retrieve the full session record.' },
        { id: 'c', text: 'It identifies the attacker’s device', correct: false, explanation: 'It is generated by the receiving server.' },
        { id: 'd', text: 'It encodes the envelope recipient list', correct: false, explanation: 'It is an opaque local identifier.' },
      ],
    },
  ],
  summaryPoints: [
    'An SMTP transaction is EHLO, MAIL FROM, RCPT TO, DATA and the content; each value except the client IP is a claim.',
    'Submission (587/465, authenticated) and relay (25) are different roles with different evidence.',
    'MX preference values determine next-hop selection; arrival at unexpected hosts can indicate gateway bypass.',
    'Reply code classes (2/3/4/5) and enhanced status codes explain rejections and bounces; backscatter indicates forged envelope senders.',
    'STARTTLS between MTAs is often opportunistic; MTA-STS and DANE enforce it. TLS is not sender authentication.',
    'Queue IDs and Message-IDs link headers to logs for scoping.',
  ],
  references: [
    { title: 'RFC 5321 – Simple Mail Transfer Protocol', url: 'https://www.rfc-editor.org/rfc/rfc5321.html', publisher: 'RFC Editor', note: 'Transaction model, MX processing, reply codes and trace fields.' },
    { title: 'RFC 6409 – Message Submission for Mail', url: 'https://www.rfc-editor.org/rfc/rfc6409.html', publisher: 'RFC Editor' },
    { title: 'RFC 3463 – Enhanced Mail System Status Codes', url: 'https://www.rfc-editor.org/rfc/rfc3463.html', publisher: 'RFC Editor' },
    { title: 'RFC 8314 – Cleartext Considered Obsolete: Use of TLS for Email Submission and Access', url: 'https://www.rfc-editor.org/rfc/rfc8314.html', publisher: 'RFC Editor' },
    { title: 'RFC 8461 – SMTP MTA Strict Transport Security (MTA-STS)', url: 'https://www.rfc-editor.org/rfc/rfc8461.html', publisher: 'RFC Editor' },
    { title: 'RFC 7505 – A "Null MX" No Service Resource Record for Domains That Accept No Mail', url: 'https://www.rfc-editor.org/rfc/rfc7505.html', publisher: 'RFC Editor' },
  ],
  analyserLinks: [
    { label: 'Routing view', description: 'See how SMTP hops are reconstructed from Received fields.', section: 'routing', sampleId: 'multi-hop-routing' },
    { label: 'Authentication view', description: 'See how the envelope sender and connecting IP feed SPF evaluation.', section: 'authentication', sampleId: 'legitimate-corporate' },
  ],
}

export default chapter
