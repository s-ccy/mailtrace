import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch06',
  pathId: 'soc',
  number: 6,
  title: 'Received Headers and SMTP Hops',
  summary: 'Parse the clauses of a Received field, understand what each records and who wrote it, and recognise normal variation across mail products versus genuine anomalies.',
  audience: 'SOC analysts who need to read trace data precisely in phishing and spoofing investigations.',
  difficulty: 'intermediate',
  estimatedMinutes: 35,
  introduction: [
    'The `Received` field is the email equivalent of a postmark. Each system that accepts a message for onward handling stamps it at the top of the header section with where it came from, who received it, how and when. Read together, these stamps describe the message’s journey — or at least the part of it that the stamping systems chose to record honestly.',
    'This chapter focuses on a single `Received` field: its formal structure in RFC 5321, the many ways real products format it, and how to extract reliable facts from it. Chapter 7 then combines multiple fields into a route, and chapter 8 decides which of them you can trust.',
  ],
  objectives: [
    'Identify the `from`, `by`, `via`, `with`, `id` and `for` clauses and the trailing date-time of a Received field.',
    'Distinguish the claimed name (HELO/EHLO), the reverse-DNS name and the IP address in the `from` clause.',
    'Interpret `with` protocol values such as SMTP, ESMTP, ESMTPS, ESMTPA, ESMTPSA and LMTP.',
    'Recognise common vendor formatting variations without misreading them as anomalies.',
    'Identify private, documentation and loopback addresses in trace data and interpret them correctly.',
    'Explain the limits of what a Received field can prove.',
  ],
  prerequisites: [
    'Chapter 5 – SMTP Communication and Mail Relaying.',
    'Familiarity with IPv4 and IPv6 address notation and reverse DNS (PTR records).',
  ],
  sections: [
    {
      id: 'received-grammar',
      title: 'The structure of a Received field',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'RFC 5321 section 4.4 requires an SMTP server that accepts a message for relay or final delivery to insert a trace record at the top of the content. It defines the Received field as a sequence of optional clauses followed by a semicolon and a date-time:',
        },
        {
          type: 'table',
          caption: 'Received field clauses',
          headers: ['Clause', 'Records', 'Who supplies the value', 'Reliability'],
          rows: [
            ['`from`', 'The client: the name it gave in EHLO/HELO, plus (usually in parentheses) the reverse-DNS name and IP address observed by the server', 'EHLO name: client. IP and rDNS: the recording server', 'IP is reliable *if* the recording server is trustworthy; EHLO name is a claim'],
            ['`by`', 'The name of the server writing the field', 'Recording server', 'As reliable as the recording server'],
            ['`via`', 'Physical link type (rarely used)', 'Recording server', 'Informational'],
            ['`with`', 'The protocol used, e.g. `ESMTPS`', 'Recording server', 'Indicates TLS and authentication use as seen by that server'],
            ['`id`', 'Local queue or transaction ID', 'Recording server', 'Links to that server’s logs'],
            ['`for`', 'The envelope recipient (usually only when there is one)', 'Recording server', 'Can reveal Bcc or alias recipients; often omitted for privacy'],
            ['`; date-time`', 'When the server received the message', 'Recording server’s clock', 'Subject to clock error and time-zone formatting'],
          ],
        },
        {
          type: 'example',
          title: 'Anatomy of one Received field',
          text: 'The border gateway of `contoso.example` recorded this field. The client called itself `mail.fabrikam.example` in EHLO; the server looked up the reverse DNS of the connecting IP and found `out-3.mailer.fabrikam.example`; the connection used TLS (`ESMTPS`); the local queue ID was `9PzR7`; the envelope recipient was `alex.morgan@contoso.example`.',
          code: [
            'Received: from mail.fabrikam.example (out-3.mailer.fabrikam.example [198.51.100.40])',
            '        by mx1.contoso.example (Postfix) with ESMTPS id 9PzR7',
            '        for <alex.morgan@contoso.example>; Tue, 15 Dec 2026 09:14:05 +0000 (UTC)',
            '',
            'from  mail.fabrikam.example               <- EHLO name (claimed by the client)',
            '      out-3.mailer.fabrikam.example       <- reverse DNS of the IP (looked up by the server)',
            '      [198.51.100.40]                     <- connecting IP (observed by the server)',
            'by    mx1.contoso.example                 <- the server writing this field',
            'with  ESMTPS                              <- Extended SMTP over TLS',
            'id    9PzR7                               <- server queue ID',
            'for   <alex.morgan@contoso.example>       <- envelope recipient',
            ';     Tue, 15 Dec 2026 09:14:05 +0000     <- timestamp from the server clock',
          ].join('\n'),
        },
        {
          type: 'paragraph',
          text: 'The EHLO name and reverse-DNS name differ here, which is common: many organisations give servers one name for EHLO and another in reverse DNS. A mismatch is a data point, not a verdict. A forward-confirmed reverse DNS check (the PTR name resolves back to the same IP) is a stronger consistency signal, but it still does not authenticate the message.',
        },
      ],
    },
    {
      id: 'with-values',
      title: 'Protocol values in the with clause',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'The `with` clause names the protocol used for the hop. IANA maintains a registry of values, originally from RFC 3848 and extended by later specifications such as RFC 6531 for internationalised mail.',
        },
        {
          type: 'table',
          caption: 'Common with values',
          headers: ['Value', 'Meaning', 'What it suggests'],
          rows: [
            ['`SMTP`', 'Plain SMTP (HELO)', 'Older or minimal software'],
            ['`ESMTP`', 'Extended SMTP (EHLO), no TLS', 'Unencrypted hop'],
            ['`ESMTPS`', 'ESMTP with STARTTLS', 'Encrypted hop'],
            ['`ESMTPA`', 'ESMTP with SMTP AUTH', 'Authenticated submission or relay'],
            ['`ESMTPSA`', 'ESMTP with STARTTLS and AUTH', 'Typical authenticated client submission'],
            ['`LMTP`', 'Local Mail Transfer Protocol', 'Final internal hop to a mailbox store'],
            ['`UTF8SMTPS` and similar', 'SMTPUTF8-enabled variants', 'Internationalised addresses in use'],
          ],
        },
        {
          type: 'paragraph',
          text: 'In practice you will also see values outside the registry, such as product-specific labels for webmail or API submission, or descriptions like `Microsoft SMTP Server (version=TLS1_2, cipher=…)`. Treat unregistered values as product vocabulary: look up the vendor’s documentation rather than assuming meaning.',
        },
      ],
    },
    {
      id: 'vendor-variation',
      title: 'Real-world variation between products',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'RFC 5321 fixes the clause keywords but leaves a great deal of freedom in what goes into comments and how names and addresses are presented. Mature analysts learn to recognise the house style of the products in their own environment so that genuine anomalies stand out.',
        },
        {
          type: 'list',
          items: [
            '**Bracket placement.** Some products write `from name ([IP])`, others `from name (rdns [IP])`, others `from [IP] (helo=name)`. All are acceptable.',
            '**Missing rDNS.** When reverse DNS fails, servers may write `unknown` or omit the name.',
            '**IPv6.** Addresses appear as `[IPv6:2001:db8::25]` or `[2001:db8::25]`.',
            '**Time zones.** Timestamps may use `+0000`, local offsets such as `-0500`, or include a comment like `(PST)`. Always normalise to UTC before comparing.',
            '**Internal hops.** Large platforms record many internal hops between their own front ends, filters and mailbox stores, often with private addresses and internal host names.',
            '**Omitted clauses.** Many servers omit `for` to avoid disclosing recipients, and some privacy-focused submission services omit the client IP entirely.',
          ],
        },
        {
          type: 'example',
          title: 'Three valid formats for the same kind of hop',
          text: 'These synthetic fields record similar events written by different products. None of the differences is suspicious on its own.',
          code: [
            'Received: from out-3.mailer.fabrikam.example (out-3.mailer.fabrikam.example [198.51.100.40])',
            '        by mx1.contoso.example with ESMTPS id 9PzR7; Tue, 15 Dec 2026 09:14:05 +0000',
            '',
            'Received: from [198.51.100.40] (helo=out-3.mailer.fabrikam.example)',
            '        by gw.contoso.example with esmtps (TLS1.3) id 1sKx9Q-0003; Tue, 15 Dec 2026 09:14:05 +0000',
            '',
            'Received: from out-3.mailer.fabrikam.example (198.51.100.40) by',
            '        edge01.contoso.example (10.40.1.7) with Microsoft SMTP Server (version=TLS1_3)',
            '        id 7F3A2C19; Tue, 15 Dec 2026 09:14:05 +0000',
          ].join('\n'),
        },
      ],
    },
    {
      id: 'ip-classification',
      title: 'Interpreting IP addresses in trace data',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Not every address in a Received field is a public internet address. Classifying each one prevents two classic errors: chasing private addresses as attacker infrastructure, and treating legitimate internal hops as anomalies.',
        },
        {
          type: 'table',
          caption: 'Address classes you will encounter',
          headers: ['Range', 'Class', 'Interpretation in Received fields'],
          rows: [
            ['`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`', 'Private (RFC 1918)', 'Internal hops inside one organisation or provider; meaningless outside that network'],
            ['`100.64.0.0/10`', 'Shared address space (carrier-grade NAT)', 'Usually a client behind an ISP’s NAT'],
            ['`127.0.0.0/8`, `::1`', 'Loopback', 'Handoff between processes on the same host (for example a content filter)'],
            ['`fc00::/7`', 'IPv6 unique local', 'Internal IPv6 hops'],
            ['`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`', 'Documentation', 'Should never appear in real traffic; used in training material such as this course'],
            ['Other public ranges', 'Global unicast', 'Candidate indicators; enrich with reputation and ownership data via approved tools'],
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'The first hop is often private — and that is fine',
          text: 'A message composed on a corporate laptop may show a private address in its earliest Received field, because the client connected to an internal submission server. The meaningful public address for attribution is the one your border server recorded.',
        },
      ],
    },
    {
      id: 'reading-a-stack',
      title: 'From single fields to a stack',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Each Received field describes one hop. In a well-behaved chain, the `by` host of one field matches (or is closely related to) the `from` host of the field above it, and timestamps increase as you move up. Chapter 7 develops this into a full reconstruction method; for now, practise reading pairs of adjacent fields.',
        },
        {
          type: 'diagram',
          title: 'How adjacent Received fields connect',
          description: 'Reading from the bottom of the header section upwards, each hop hands the message to the next.',
          steps: [
            { label: 'Hop 1 (lowest field): from client by submission server', detail: 'Written by the sender’s submission server. Often shows a private or omitted client IP.' },
            { label: 'Hop 2: from submission server by outbound relay', detail: 'The by host of hop 1 should appear as the from host here.' },
            { label: 'Hop 3: from outbound relay by your border MX', detail: 'Written by your infrastructure. Records the public IP of the relay — the trust boundary.' },
            { label: 'Hop 4 (top field): from border MX by internal mailbox server', detail: 'Internal hop, usually with private addresses and LMTP or ESMTP.' },
          ],
        },
        {
          type: 'paragraph',
          text: 'When adjacent fields do not connect — the `by` name of one hop bears no relation to the `from` name of the next, or the timestamps go backwards — you have a discontinuity. It may be explained by load balancers, aliases, missing hops or clock skew; it may also be the seam where fabricated fields were inserted below a real one.',
        },
      ],
    },
    {
      id: 'limits',
      title: 'What a Received field cannot prove',
      level: 'core',
      blocks: [
        {
          type: 'list',
          items: [
            'It cannot prove that the message originated at the lowest hop. A sender can add any number of fabricated Received fields before handing the message to the first honest server.',
            'It cannot prove geographical location. IP geolocation is an estimate, and cloud and VPN infrastructure obscure the real client.',
            'It cannot prove the identity of a person. Even a reliable client IP identifies a network endpoint, which may be shared, compromised or a proxy.',
            'It does not record every network device the message crossed. Only systems that accepted the message at the application layer add Received fields; routers and many proxies do not.',
            'Its timestamps reflect each server’s clock, which can be wrong.',
          ],
        },
        {
          type: 'callout',
          tone: 'standard',
          title: 'MailTrace’s wording',
          text: 'MailTrace calls the reconstructed sequence the “recorded route” and never describes it as the complete physical path. Use the same caution in reports.',
        },
      ],
    },
    {
      id: 'advanced-forgery-signs',
      title: 'Advanced: signs of fabricated trace fields',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'Everything written below your trust boundary is controlled, directly or indirectly, by the sender or their providers. Fabricated fields are usually intended to lend credibility (for example a fake hop through the impersonated bank’s mail servers) or to mislead attribution. The following patterns are worth noting, while remembering that each has benign explanations too.',
        },
        {
          type: 'list',
          items: [
            '**Hops naming the impersonated organisation’s infrastructure** below a boundary hop from an unrelated provider, without any authentication result supporting that organisation.',
            '**Timestamps that are inconsistent** with the boundary hop, such as sender-side hops dated after your server received the message, or a uniform pattern of identical seconds across hops.',
            '**Syntax that matches no product** you know, or that mixes styles of different products within a single field.',
            '**Documentation, reserved or impossible IP addresses** in supposed public hops (outside training material).',
            '**Queue IDs or protocol labels in formats** inconsistent with the product named in the field.',
          ],
        },
        {
          type: 'paragraph',
          text: 'You rarely need to prove fabrication. It is usually enough to state that the fields below the boundary are unverified and that authentication results from your own systems do not support the sender’s claimed origin.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'Received header', definition: 'A trace field added by each server that accepts a message, recording from, by, with, id, for and a timestamp.', glossaryId: 'received-header' },
    { term: 'HELO/EHLO name', definition: 'The name the SMTP client announces; recorded in the from clause as a claim.', glossaryId: 'helo' },
    { term: 'Reverse DNS (PTR)', definition: 'A DNS lookup mapping an IP address to a host name; recorded by many servers in the from clause.', glossaryId: 'dns' },
    { term: 'ESMTPS', definition: 'A with-clause value indicating Extended SMTP protected by STARTTLS.' },
    { term: 'Hop', definition: 'One handover of the message from one server to another, recorded by one Received field.' },
    { term: 'Trust boundary', definition: 'The point above which Received fields were written by systems you trust.', glossaryId: 'trust-boundary' },
  ],
  misconceptions: [
    {
      misconception: 'The bottom Received field shows where the message really came from.',
      correction: 'The bottom field is the oldest recorded hop, but anything below your trust boundary may be fabricated. The reliable origin for your purposes is the connecting IP recorded by your border server.',
    },
    {
      misconception: 'If the EHLO name and the reverse DNS name differ, the message is spoofed.',
      correction: 'Such differences are common in legitimate infrastructure. They are one data point among many.',
    },
    {
      misconception: 'Private IP addresses in Received fields indicate tampering.',
      correction: 'Private addresses routinely appear in internal hops within an organisation or provider and in the first hop from a corporate client.',
    },
    {
      misconception: 'Received fields list every device the message passed through.',
      correction: 'Only systems that accepted the message at the mail layer add Received fields. Network devices and many proxies leave no trace.',
    },
  ],
  exercise: {
    title: 'Decompose and classify Received fields',
    scenario: 'You are reviewing a message that arrived via several internal and external hops. You need to explain each hop to a junior analyst.',
    tasks: [
      'Open the multi-hop-routing sample in the Routing view and the Raw view side by side.',
      'For each Received field, write down the from (EHLO name, rDNS name, IP), by, with, id, for and timestamp values that are present.',
      'Classify every IP address as private, loopback, documentation or public.',
      'Identify which hop was recorded by the receiving organisation’s border server.',
      'Mark any adjacent pair whose by and from hosts do not connect, and suggest a benign explanation.',
    ],
    solution: [
      'Parsing each field into clauses produces a table with one row per hop; missing clauses are normal.',
      'Internal hops show private or loopback addresses; the boundary hop shows the public address of the sending relay. (In this training sample, public addresses come from documentation ranges.)',
      'The boundary hop is the lowest field whose by host belongs to the receiving organisation and whose from address is external.',
      'Typical benign explanations for discontinuities are load-balanced host names, different internal and external names for the same server, and content filters that hand messages back via loopback.',
      'Compare your table with the analyser’s routing table and investigate any differences in the Raw view.',
    ],
    analyserLink: {
      label: 'Open the multi-hop routing sample',
      description: 'Inspect parsed hops, IP classes and timestamps.',
      section: 'routing',
      sampleId: 'multi-hop-routing',
    },
  },
  quiz: [
    {
      id: 'soc-ch06-q1',
      question: 'In `from mail.fabrikam.example (out-3.mailer.fabrikam.example [198.51.100.40])`, which part was supplied by the connecting client?',
      options: [
        { id: 'a', text: '`mail.fabrikam.example`', correct: true, explanation: 'Correct. The first name is normally the EHLO/HELO name announced by the client.' },
        { id: 'b', text: '`out-3.mailer.fabrikam.example`', correct: false, explanation: 'This is the reverse-DNS name looked up by the recording server.' },
        { id: 'c', text: '`198.51.100.40`', correct: false, explanation: 'The IP is observed by the server from the TCP connection.' },
        { id: 'd', text: 'All three were supplied by the client', correct: false, explanation: 'Only the EHLO name comes from the client.' },
      ],
    },
    {
      id: 'soc-ch06-q2',
      question: 'What does `with ESMTPSA` indicate about a hop?',
      options: [
        { id: 'a', text: 'Plain SMTP without extensions', correct: false, explanation: 'That would be `SMTP`.' },
        { id: 'b', text: 'Extended SMTP with STARTTLS and SMTP authentication', correct: true, explanation: 'Correct. The S indicates TLS and the A indicates authentication (RFC 3848).' },
        { id: 'c', text: 'The message passed SPF and DKIM', correct: false, explanation: 'The with clause says nothing about SPF or DKIM.' },
        { id: 'd', text: 'The hop used LMTP to a mailbox store', correct: false, explanation: 'That would be `LMTP`.' },
      ],
    },
    {
      id: 'soc-ch06-q3',
      question: 'The lowest Received field shows a client IP of `10.12.4.33`. What is the most reasonable interpretation?',
      options: [
        { id: 'a', text: 'The field is forged because private IPs cannot send email', correct: false, explanation: 'Clients inside corporate networks commonly submit mail from private addresses.' },
        { id: 'b', text: 'The attacker is located at 10.12.4.33 and should be blocked', correct: false, explanation: 'Private addresses are not globally routable and identify nothing outside that network.' },
        { id: 'c', text: 'It likely reflects submission from a client inside the sender’s internal network; it has no meaning outside that network', correct: true, explanation: 'Correct. Classify it as private and focus on the boundary hop for attribution.' },
        { id: 'd', text: 'The message must have been sent internally within your organisation', correct: false, explanation: 'The private address belongs to whichever network wrote that hop, which may be the sender’s.' },
      ],
    },
    {
      id: 'soc-ch06-q4',
      question: 'Why should Received timestamps be normalised to UTC before comparison?',
      options: [
        { id: 'a', text: 'Because RFC 5321 requires all servers to use UTC', correct: false, explanation: 'Servers may use any zone offset; that is why normalisation is needed.' },
        { id: 'b', text: 'Because different servers write different zone offsets, and comparing local times directly gives wrong delays', correct: true, explanation: 'Correct. Convert each timestamp using its offset before calculating differences.' },
        { id: 'c', text: 'Because UTC timestamps cannot be forged', correct: false, explanation: 'Any timestamp in a sender-controlled field can be forged.' },
        { id: 'd', text: 'Because email clients display only UTC', correct: false, explanation: 'Clients usually display local time; this does not affect analysis.' },
      ],
    },
    {
      id: 'soc-ch06-q5',
      question: 'Which of the following can a Received field NOT establish?',
      options: [
        { id: 'a', text: 'The name of the server that wrote it', correct: false, explanation: 'The by clause records this, and it is reliable for your own servers.' },
        { id: 'b', text: 'The connecting IP observed by a trusted recording server', correct: false, explanation: 'This is precisely what a trusted server’s Received field reliably records.' },
        { id: 'c', text: 'The complete physical network path and the sender’s real-world identity', correct: true, explanation: 'Correct. Only mail-layer hops are recorded, and IPs do not identify people.' },
        { id: 'd', text: 'Whether the hop used TLS, as seen by the recording server', correct: false, explanation: 'The with clause (e.g. ESMTPS) and comments often record this.' },
      ],
    },
    {
      id: 'soc-ch06-q6',
      question: 'The `for` clause shows `<finance-team@contoso.example>` but the `To:` header shows a different address. What does this suggest?',
      options: [
        { id: 'a', text: 'The headers are corrupted', correct: false, explanation: 'Envelope and header recipients routinely differ.' },
        { id: 'b', text: 'The message was delivered to an envelope recipient not shown in To:, such as a Bcc, list or alias', correct: true, explanation: 'Correct. The for clause reflects the envelope recipient at that hop.' },
        { id: 'c', text: 'The message definitely bypassed the mail gateway', correct: false, explanation: 'Nothing in this observation suggests a bypass.' },
        { id: 'd', text: 'The for clause is the From address', correct: false, explanation: 'The for clause records a recipient, not the sender.' },
      ],
    },
  ],
  summaryPoints: [
    'Each Received field records one hop: from, by, via, with, id, for and a timestamp.',
    'In the from clause, the EHLO name is a client claim; the IP and rDNS name were recorded by the server.',
    'With values such as ESMTPS and ESMTPSA reveal TLS and authentication at that hop.',
    'Products format Received fields differently; learn your environment’s house style.',
    'Classify IP addresses before using them; private and loopback addresses are normal in internal hops.',
    'Received fields describe a recorded route, not the complete physical path or the sender’s identity.',
  ],
  references: [
    { title: 'RFC 5321 – Simple Mail Transfer Protocol (section 4.4, Trace Information)', url: 'https://www.rfc-editor.org/rfc/rfc5321.html', publisher: 'RFC Editor' },
    { title: 'RFC 3848 – ESMTP and LMTP Transmission Types Registration', url: 'https://www.rfc-editor.org/rfc/rfc3848.html', publisher: 'RFC Editor' },
    { title: 'RFC 6531 – SMTP Extension for Internationalized Email', url: 'https://www.rfc-editor.org/rfc/rfc6531.html', publisher: 'RFC Editor' },
    { title: 'RFC 5322 – Internet Message Format (section 3.6.7, Trace Fields)', url: 'https://www.rfc-editor.org/rfc/rfc5322.html', publisher: 'RFC Editor' },
    { title: 'NIST SP 800-177 Rev. 1 – Trustworthy Email', url: 'https://csrc.nist.gov/pubs/sp/800/177/r1/final', publisher: 'NIST' },
  ],
  analyserLinks: [
    { label: 'Routing analysis', description: 'View parsed Received hops with IP classification and timestamps.', section: 'routing', sampleId: 'multi-hop-routing' },
    { label: 'Missing Received fields', description: 'See how the analyser reports a message with absent trace data.', section: 'routing', sampleId: 'missing-received' },
  ],
}

export default chapter
