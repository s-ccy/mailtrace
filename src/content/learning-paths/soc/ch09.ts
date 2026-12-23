import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch09',
  pathId: 'soc',
  number: 9,
  title: 'SPF Fundamentals and Evaluation',
  summary: 'Understand exactly what the Sender Policy Framework authenticates, how a receiver evaluates an SPF record, what each of the seven results means, and how to use SPF evidence correctly during phishing triage.',
  audience: 'SOC analysts, email administrators and incident responders who need to interpret SPF results in reported messages.',
  difficulty: 'intermediate',
  estimatedMinutes: 35,
  introduction: [
    'SPF is usually the first email authentication result an analyst sees, and it is also the one most often misread. A ticket that says “SPF passed, so the email is genuine” is one of the most common errors in junior phishing triage. The opposite error is just as common: “SPF failed, so it is definitely spoofed”, written about a perfectly ordinary newsletter that happened to pass through a forwarding service.',
    'This chapter explains what SPF actually checks. In one sentence: SPF lets the owner of a domain publish, in DNS, a list of hosts that are authorised to use that domain in the SMTP envelope, and lets a receiving server compare the connecting IP address against that list. Everything else in this chapter follows from that sentence, including the most important limitation: SPF says nothing directly about the `From:` address the user sees.',
    'You will learn the structure of an SPF record, how a receiver walks through mechanisms and qualifiers, why there is a hard limit on DNS lookups, what `pass`, `fail`, `softfail`, `neutral`, `none`, `temperror` and `permerror` mean, and how forwarding breaks SPF. The chapter finishes with a triage method you can apply to any reported message.',
  ],
  objectives: [
    'State precisely which identities SPF authenticates (MAIL FROM and HELO) and which it does not (the header From).',
    'Read an SPF record and predict the result for a given client IP address.',
    'Explain the 10 DNS-lookup limit and the void-lookup limit, and recognise the resulting `permerror`.',
    'Interpret all seven SPF results and describe how receivers commonly act on them.',
    'Explain why forwarding and mailing lists cause SPF failures for legitimate mail.',
    'Use SPF evidence correctly in a triage note, including its provenance and limitations.',
  ],
  prerequisites: [
    'Path C chapter 1 (envelope versus content) and chapter 5 (SMTP communication and relaying).',
    'Path C chapter 8 (trust boundaries), so you know which header fields your own infrastructure added.',
    'Basic DNS knowledge: TXT records, A/AAAA records and MX records.',
  ],
  sections: [
    {
      id: 'what-spf-authenticates',
      title: 'What SPF authenticates – and what it does not',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'In everyday terms, SPF lets a domain publish a sending list. The receiving mail service checks whether the server that connected is allowed to use a particular sending domain. It checks a delivery address, not necessarily the address shown to the reader. A pass or failure is a clue, not a judgement that the message is safe or dangerous.',
        },
        {
          type: 'paragraph',
          text: 'SPF is defined in RFC 7208. It answers one narrow question: *is the host at this IP address authorised by the domain owner to send mail that uses this domain in the SMTP envelope?* The receiving server already knows the IP address of the client that connected to it, because that is a property of the TCP connection rather than something the sender writes. It then looks up the SPF record of the relevant domain and checks whether that IP address is listed.',
        },
        {
          type: 'paragraph',
          text: 'The “relevant domain” is the important part. RFC 7208 defines two identities that SPF can check. The **MAIL FROM identity** is the domain of the reverse-path given in the SMTP `MAIL FROM` command – the envelope sender, later recorded in `Return-Path:` at delivery. The **HELO identity** is the host name the client announced in its `HELO` or `EHLO` command. RFC 7208 recommends checking HELO as well, and when the reverse-path is null (as it is for bounce messages) the MAIL FROM check is performed using `postmaster@` plus the HELO name.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'SPF never looks at the visible From address',
          text: 'Nothing in SPF evaluation reads the `From:` header field that the recipient sees. An attacker can send from infrastructure they control, use their own domain in `MAIL FROM`, obtain a perfectly valid SPF `pass`, and still put `From: Northwind Bank <security@northwind-bank.example>` in the message. Connecting SPF to the visible From domain is the job of DMARC alignment (chapter 11).',
        },
        {
          type: 'paragraph',
          text: 'It also helps to be clear about what SPF says about the *message*. An SPF pass relates to the SMTP transaction between one client and one receiving server. It does not protect the content from modification, it does not survive the message being relayed by another server, and it says nothing about whether the content is safe, honest or wanted. It is a statement about the path of the final hop into the evaluating server, nothing more.',
        },
        {
          type: 'table',
          caption: 'Identities in a message and whether SPF evaluates them',
          headers: ['Identity', 'Example', 'Evaluated by SPF?', 'Notes'],
          rows: [
            ['Envelope MAIL FROM', '`MAIL FROM:<bounce@mail.fabrikam.example>`', 'Yes – the primary check', 'Copied into `Return-Path:` at final delivery.'],
            ['HELO/EHLO name', '`EHLO out-2.mail.fabrikam.example`', 'Yes – recommended', 'Used for the MAIL FROM check when the reverse-path is null.'],
            ['Header From', '`From: Fabrikam <news@fabrikam.example>`', 'No', 'Only linked to SPF through DMARC alignment.'],
            ['Reply-To', '`Reply-To: billing@fabrikam.example`', 'No', 'Never authenticated by any of SPF, DKIM or DMARC.'],
            ['Sender', '`Sender: list@lists.fabrikam.example`', 'No', 'Informational header only.'],
          ],
        },
      ],
    },
    {
      id: 'spf-records',
      title: 'Anatomy of an SPF record',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'An SPF record is a DNS `TXT` record published at the domain itself (not at a special prefix such as `_spf`, although organisations often use names like that for included sub-records). The record must begin with the version string `v=spf1`. A domain must not publish more than one SPF record: if a receiver finds two `TXT` records beginning with `v=spf1`, the result is `permerror`. The dedicated SPF DNS record type that existed during experimentation is no longer used; RFC 7208 requires `TXT` only.',
        },
        {
          type: 'paragraph',
          text: 'After the version string comes a space-separated list of **mechanisms** and **modifiers**. Mechanisms describe sets of hosts; each may carry a **qualifier** that decides the result if that mechanism matches. Modifiers change how evaluation proceeds.',
        },
        {
          type: 'table',
          caption: 'SPF mechanisms (RFC 7208 section 5)',
          headers: ['Mechanism', 'Matches when…', 'Causes a DNS lookup?'],
          rows: [
            ['`ip4:` / `ip6:`', 'The client IP is in the given address or CIDR range.', 'No'],
            ['`a`', 'The client IP is one of the A/AAAA addresses of the domain (or a named domain).', 'Yes'],
            ['`mx`', 'The client IP is an address of one of the domain’s MX hosts.', 'Yes (plus address lookups for each MX)'],
            ['`include:`', 'The SPF evaluation of another domain returns `pass`.', 'Yes'],
            ['`exists:`', 'An A lookup on the constructed name returns any record.', 'Yes'],
            ['`ptr`', 'Reverse DNS of the client validates against the domain. Deprecated: RFC 7208 says it SHOULD NOT be used.', 'Yes'],
            ['`all`', 'Always matches. Used last, as the default.', 'No'],
          ],
        },
        {
          type: 'table',
          caption: 'Qualifiers and the result they produce on a match',
          headers: ['Qualifier', 'Result', 'Typical meaning'],
          rows: [
            ['`+` (default if omitted)', 'pass', 'The host is authorised.'],
            ['`-`', 'fail', 'The host is explicitly not authorised.'],
            ['`~`', 'softfail', 'Probably not authorised; the owner is not prepared to assert a hard fail.'],
            ['`?`', 'neutral', 'The owner makes no assertion about this host.'],
          ],
        },
        {
          type: 'paragraph',
          text: 'Two modifiers are defined. `redirect=` replaces the current record with the record of another domain if no mechanism matched; it is commonly used so that many domains share one policy. `exp=` names a domain whose `TXT` record supplies an explanation string for failures. Unknown modifiers are ignored, which allows the format to be extended.',
        },
        {
          type: 'example',
          title: 'A synthetic SPF record and its evaluation',
          text: 'Contoso’s receiving server is evaluating a message whose envelope sender is `invoices@fabrikam.example`. Fabrikam publishes the record below. Mechanisms are evaluated left to right and the first match decides the result.',
          code: [
            'fabrikam.example.  TXT  "v=spf1 ip4:198.51.100.0/26 include:_spf.mailer.example mx -all"',
            '',
            'Client 198.51.100.40   -> matches ip4:198.51.100.0/26          -> pass',
            'Client 203.0.113.77    -> no ip4 match; include returns pass  -> pass',
            '                          (only if _spf.mailer.example lists 203.0.113.77)',
            'Client 192.0.2.200     -> no match for ip4, include or mx     -> -all -> fail',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'simplification',
          title: 'Simplified model',
          text: 'The evaluation above is the conceptual model. Real implementations also handle macros (for example `%{i}` for the client IP), IPv6 dual-CIDR lengths, the `exp` explanation lookup, and timeouts. The ordering and first-match rule are exact; the rest is detail you will rarely need during triage.',
        },
      ],
    },
    {
      id: 'evaluation-flow',
      title: 'How a receiver evaluates SPF',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'RFC 7208 describes evaluation as a function called `check_host()` that takes three inputs: the client IP address, the domain to check, and the sender mailbox. It returns one of seven results. The function can be run at several points during the SMTP conversation – after `HELO`, after `MAIL FROM`, or later once the message has been received – but the inputs are always facts from the SMTP session, not from the message headers.',
        },
        {
          type: 'diagram',
          title: 'SPF evaluation for the MAIL FROM identity',
          description: 'The steps a receiving server follows from accepting a connection to recording an SPF result.',
          steps: [
            { label: 'Client connects', detail: 'The receiver records the client IP address from the TCP connection, e.g. 198.51.100.40.' },
            { label: 'HELO/EHLO received', detail: 'The receiver may run check_host() for the HELO identity.' },
            { label: 'MAIL FROM received', detail: 'The domain of the reverse-path (e.g. mail.fabrikam.example) becomes the domain to check. A null reverse-path uses postmaster@ the HELO name.' },
            { label: 'Fetch TXT records', detail: 'Exactly one record starting with v=spf1 must exist. None → result none. More than one → permerror. DNS failure → temperror.' },
            { label: 'Evaluate mechanisms left to right', detail: 'Count DNS-querying terms; more than 10 → permerror. The first matching mechanism supplies the result via its qualifier.' },
            { label: 'No match', detail: 'Apply redirect= if present; otherwise the result is neutral.' },
            { label: 'Record the result', detail: 'The receiver adds Received-SPF and/or an spf= clause in Authentication-Results, then applies local policy.' },
          ],
        },
        {
          type: 'subheading',
          text: 'The seven SPF results',
        },
        {
          type: 'table',
          caption: 'SPF results (RFC 7208 section 2.6) and how to read them in an investigation',
          headers: ['Result', 'Meaning', 'Investigative reading'],
          rows: [
            ['pass', 'The client is authorised to use the domain.', 'The final hop came from a host the envelope domain authorises. Says nothing about the From header or content.'],
            ['fail', 'The client is explicitly not authorised (`-` qualifier matched).', 'Significant for direct mail, but common and benign after forwarding.'],
            ['softfail', 'Probably not authorised (`~` qualifier matched).', 'Weak negative signal. Many domains end with `~all` while they audit their senders.'],
            ['neutral', 'The domain owner makes no assertion (`?` qualifier, or no match and no `all`).', 'Treat as no information.'],
            ['none', 'No SPF record, or the domain could not be determined.', 'No information. Common for HELO names and small domains. Not suspicious in itself.'],
            ['temperror', 'A transient error, usually a DNS timeout.', 'No conclusion. The sending server may retry.'],
            ['permerror', 'The record could not be correctly interpreted (syntax error, multiple records, too many lookups).', 'A configuration problem at the sending domain. Not evidence of malice, but means SPF cannot help.'],
          ],
        },
        {
          type: 'callout',
          tone: 'standard',
          title: 'What the standard says about acting on results',
          text: 'RFC 7208 describes what each result means and gives guidance, but it does not oblige a receiver to reject on `fail`. Receivers combine SPF with DKIM, DMARC, reputation and content analysis. DMARC (RFC 9989 section 7.1) also warns that rejecting on SPF `-all` early in the SMTP session can discard mail that would have passed DMARC through an aligned DKIM signature.',
        },
      ],
    },
    {
      id: 'lookup-limits',
      title: 'DNS lookup limits and permerror',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'Because one SPF record can include others, and those can include more, evaluation could in principle generate a large number of DNS queries. RFC 7208 section 4.6.4 therefore sets hard limits. The terms that cause DNS queries – `include`, `a`, `mx`, `ptr`, `exists` and the `redirect` modifier – may be used at most **10** times in total across the whole evaluation, including nested includes. Exceeding the limit produces `permerror`. The `ip4`, `ip6` and `all` mechanisms do not count.',
        },
        {
          type: 'list',
          items: [
            'Each `mx` mechanism may lead to at most 10 address lookups for the MX hosts it returns; exceeding that makes the mechanism return `permerror`.',
            'Each `ptr` mechanism may consider at most 10 PTR names; additional names are ignored.',
            'Implementations SHOULD limit **void lookups** – queries that return no answer or NXDOMAIN – to two. Exceeding the limit produces `permerror`.',
            'Implementations SHOULD bound the total evaluation time; RFC 7208 suggests allowing at least 20 seconds, with `temperror` if the limit is exceeded.',
          ],
        },
        {
          type: 'paragraph',
          text: 'In practice, `permerror` from too many lookups is one of the most common SPF misconfigurations in organisations that use several cloud services, each of which asks customers to add another `include:`. For the analyst, the significance is that the sending domain’s SPF provides no protection at all for any message: an attacker using that domain in the envelope would not receive a `fail`. Chapter 21 covers these misconfigurations in more depth.',
        },
        {
          type: 'example',
          title: 'An over-complex record',
          text: 'This synthetic record has seven includes. If those included records themselves contain four more DNS-querying terms between them, the total reaches 11 and the evaluation ends in `permerror` regardless of the client IP.',
          code: [
            'contoso-payroll.example. TXT "v=spf1 include:_spf.crm.example include:_spf.hr.example',
            '    include:_spf.ticketing.example include:_spf.marketing.example',
            '    include:_spf.mailer.example include:_spf.survey.example include:_spf.backup.example ~all"',
            '',
            'Authentication-Results: mx1.contoso.example;',
            '    spf=permerror (too many DNS lookups) smtp.mailfrom=contoso-payroll.example',
          ].join('\n'),
        },
        {
          type: 'subheading',
          text: 'The HELO check and null senders',
        },
        {
          type: 'paragraph',
          text: 'Bounce messages (delivery status notifications) are sent with an empty reverse-path, `MAIL FROM:<>`, to prevent bounce loops. With no domain to check, RFC 7208 uses the HELO name: the identity becomes `postmaster@` followed by the HELO domain. If you see `smtp.mailfrom=postmaster@out-2.mail.fabrikam.example` or `identity=helo` in a result, this is why. Because many organisations publish no SPF record for individual server host names, `none` is a frequent HELO result and is not suspicious by itself.',
        },
      ],
    },
    {
      id: 'forwarding',
      title: 'Why forwarding breaks SPF',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'SPF authorises the *last* hop into the evaluating server. When a message is relayed by a third party – a user’s automatic forwarding rule to another provider, an alumni address, or a mailing list – the final hop comes from the forwarder’s IP address, not from the original sender’s. If the forwarder keeps the original envelope sender, the original domain’s SPF record will not list the forwarder, and the result is `fail` or `softfail` even though nothing malicious happened.',
        },
        {
          type: 'paragraph',
          text: 'Some forwarders rewrite the envelope sender to one of their own addresses, a technique often called the Sender Rewriting Scheme (SRS). That makes SPF pass again, but for the forwarder’s domain – which no longer aligns with the original `From:` domain for DMARC purposes. This is the core reason DMARC relies on DKIM to survive forwarding (DKIM signatures usually survive relaying unchanged), and why ARC was developed (chapter 13). RFC 9989 is explicit that domains publishing `p=reject` must not rely solely on SPF and must apply valid DKIM signatures.',
        },
        {
          type: 'example',
          title: 'A legitimate message failing SPF after forwarding',
          text: 'A Fabrikam newsletter was sent to a user’s alumni address, which forwarded it to their Contoso mailbox. Contoso’s gateway sees the forwarder’s IP address. SPF fails, but the Fabrikam DKIM signature still verifies, so DMARC passes through aligned DKIM.',
          code: [
            'Authentication-Results: mx1.contoso.example;',
            '    spf=fail (198.51.100.77 is not permitted by news.fabrikam.example)',
            '        smtp.mailfrom=bounce@news.fabrikam.example;',
            '    dkim=pass header.d=fabrikam.example header.s=nl2026;',
            '    dmarc=pass header.from=fabrikam.example',
            'Received: from relay.alumni.example (relay.alumni.example [198.51.100.77])',
            '    by mx1.contoso.example with ESMTPS; Mon, 14 Dec 2026 08:02:11 +0000',
            'Received: from out-4.news.fabrikam.example (out-4.news.fabrikam.example [203.0.113.14])',
            '    by relay.alumni.example with ESMTPS; Mon, 14 Dec 2026 08:02:09 +0000',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Triage tip',
          text: 'When SPF fails, look one hop down the `Received:` chain. If the connecting host is a known forwarder, mailing list or security gateway, and DKIM for the From domain verifies, the SPF failure is very likely an artefact of the mail path rather than a sign of spoofing.',
        },
      ],
    },
    {
      id: 'triage-method',
      title: 'Using SPF evidence in triage',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'MailTrace and most analysis tools show SPF results that were *reported* by a receiving server in `Authentication-Results:` or `Received-SPF:`. Before relying on any reported result, establish its provenance: was it added by your own trusted gateway, at the top of the header block, with your own authentication service identifier? Results claimed further down the header block, or by servers outside your trust boundary, are claims written by someone else and may be forged (chapters 8 and 12).',
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'Locate the `Authentication-Results:` or `Received-SPF:` field added by your own border infrastructure. Ignore similar fields lower down unless you have a reason to trust their author.',
            'Record the result, the checked identity (`smtp.mailfrom` or `smtp.helo`) and the client IP. Note the provenance as *reported by* the named server.',
            'Compare the SPF-checked domain with the `From:` domain. If they share an organisational domain, SPF may contribute to DMARC through relaxed alignment; if not, an SPF pass is irrelevant to whether the From address is genuine.',
            'Check the client IP against the `Received:` field added by your gateway. They should match. A mismatch suggests the result was not produced by the hop you think it was.',
            'If the result is `fail` or `softfail`, inspect the hop before your gateway: forwarders and lists explain many failures.',
            'If the result is `permerror` or `temperror`, note that SPF provides no information and rely on DKIM and DMARC.',
            'If you independently re-evaluate SPF later, record that DNS may have changed since delivery; your result is a present-day check, not a reconstruction of the original evaluation.',
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Good practice for case notes',
          text: 'Write “Contoso gateway mx1.contoso.example reported SPF pass for envelope domain mailer.example (client 203.0.113.14); this domain does not align with the From domain northwind-bank.example” rather than “SPF passed”. The second wording invites a reader to conclude that the sender was authenticated.',
        },
        {
          type: 'paragraph',
          text: 'In MITRE ATT&CK terms, SPF results feed into the assessment of Phishing ([T1566](https://attack.mitre.org/techniques/T1566/)) but do not by themselves identify a technique. An SPF pass for an attacker-registered lookalike envelope domain is, however, a useful indicator that the sender controls their own infrastructure, which is relevant when considering Acquire Infrastructure: Domains ([T1583.001](https://attack.mitre.org/techniques/T1583/001/)). As always, a possible technique association is a hypothesis to test, not proof of a particular actor.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'SPF', definition: 'Sender Policy Framework (RFC 7208): a DNS-published list of hosts authorised to use a domain in the SMTP MAIL FROM and HELO identities.', glossaryId: 'spf' },
    { term: 'Envelope sender (MAIL FROM)', definition: 'The reverse-path given in the SMTP MAIL FROM command; receives bounces and is the primary identity SPF checks.', glossaryId: 'envelope-sender' },
    { term: 'HELO identity', definition: 'The host name a client announces in HELO/EHLO; SPF can check it and uses it when the reverse-path is null.', glossaryId: 'helo' },
    { term: 'Mechanism', definition: 'A term in an SPF record (ip4, ip6, a, mx, include, exists, ptr, all) describing a set of hosts to match against.' },
    { term: 'Qualifier', definition: 'The prefix on a mechanism (+, -, ~, ?) that determines the result when it matches.' },
    { term: 'permerror', definition: 'An SPF result meaning the record could not be interpreted, e.g. syntax error, multiple records or more than 10 DNS-querying terms.' },
    { term: 'Void lookup', definition: 'A DNS query made during SPF evaluation that returns no records or NXDOMAIN; RFC 7208 recommends limiting these to two.' },
    { term: 'Received-SPF', definition: 'A trace header field defined by RFC 7208 in which an SPF verifier records its result and inputs.' },
    { term: 'Header From', definition: 'The author address shown to the user; not evaluated by SPF.', glossaryId: 'header-from' },
    { term: 'TXT record', definition: 'A DNS record type holding text; SPF records are published as TXT records beginning v=spf1.', glossaryId: 'txt-record' },
  ],
  misconceptions: [
    {
      misconception: 'An SPF pass proves the email came from the organisation in the From address.',
      correction: 'SPF evaluates the envelope MAIL FROM (or HELO) domain, not the visible From. An attacker can pass SPF for their own domain while displaying any From address. Only DMARC alignment links the two.',
    },
    {
      misconception: 'An SPF fail always means the message is spoofed.',
      correction: 'Forwarding, mailing lists and some gateways routinely cause SPF failures for legitimate mail. Check the hop before your gateway and the DKIM result before concluding anything.',
    },
    {
      misconception: 'A permerror means the sender is malicious.',
      correction: 'Permerror indicates a broken SPF record, usually too many DNS lookups or duplicate records. It is a configuration problem at the domain owner and removes SPF as a source of evidence.',
    },
    {
      misconception: 'An SPF result in any Received-SPF header can be trusted.',
      correction: 'Received-SPF is a trace field anyone can write. Only results added by your own trusted infrastructure, above the trust boundary, are meaningful.',
    },
    {
      misconception: 'Ending a record with -all instead of ~all makes a domain immune to spoofing.',
      correction: 'The qualifier affects only the SPF result for the envelope domain. Visible From spoofing is addressed by DMARC at enforcement, and receivers decide independently how to act on SPF fail.',
    },
  ],
  exercise: {
    title: 'Interpreting SPF in a reported payroll email',
    scenario: 'A Contoso employee reports an email that appears to come from `Contoso Payroll <payroll@contoso-payroll.example>` asking them to confirm their bank details. The top `Authentication-Results:` field, added by Contoso’s gateway `mx1.contoso.example`, reads: `spf=pass smtp.mailfrom=notify@payroll-updates.example; dkim=none; dmarc=fail header.from=contoso-payroll.example`. The `Received:` field added by mx1 shows the client `[203.0.113.88]`. A second `Received-SPF: pass` header lower down claims to have been added by `mx.contoso-payroll.example`.',
    tasks: [
      'Which domain did SPF actually evaluate, and does it align with the From domain?',
      'How much weight should you give the lower Received-SPF header, and why?',
      'Write a one-sentence case note describing the SPF evidence accurately.',
      'What other evidence would you look at next?',
    ],
    solution: [
      'SPF evaluated `payroll-updates.example`, the envelope MAIL FROM domain. It does not share an organisational domain with `contoso-payroll.example`, so it cannot contribute to DMARC; that is why DMARC failed despite the SPF pass.',
      'Very little. It sits below Contoso’s trust boundary and claims to come from the impersonated domain’s own server. It could have been written by the sender and must be treated as an unverified claim.',
      'Example: “mx1.contoso.example reported SPF pass for unrelated envelope domain payroll-updates.example from 203.0.113.88; no DKIM signature; DMARC fail for From domain contoso-payroll.example.”',
      'Check the age and registration of `payroll-updates.example` (an external lookup, done deliberately and safely), the Reply-To field, any URLs and their destinations, other recipients of the same campaign in mail logs, and whether `contoso-payroll.example` is a genuine supplier domain. Consider mapping to T1566 and, if the domain is attacker-registered, T1583.001.',
    ],
    analyserLink: {
      label: 'Analyse the payroll phishing sample',
      description: 'Open the authentication section to compare the SPF-checked domain with the From domain.',
      section: 'authentication',
      sampleId: 'payroll-phish',
    },
  },
  quiz: [
    {
      id: 'soc-ch09-q1',
      question: 'Which identity does SPF primarily evaluate?',
      options: [
        { id: 'a', text: 'The domain in the `From:` header field', correct: false, explanation: 'SPF never reads the header From. That gap is what DMARC alignment addresses.' },
        { id: 'b', text: 'The domain of the SMTP `MAIL FROM` reverse-path', correct: true, explanation: 'Correct. The MAIL FROM identity is the primary SPF check; the HELO identity may also be checked.' },
        { id: 'c', text: 'The domain in the `Reply-To:` header field', correct: false, explanation: 'Reply-To is not authenticated by SPF, DKIM or DMARC.' },
        { id: 'd', text: 'The domain in the DKIM `d=` tag', correct: false, explanation: 'The `d=` tag is the DKIM signing domain, evaluated by DKIM rather than SPF.' },
      ],
    },
    {
      id: 'soc-ch09-q2',
      question: 'A record reads `v=spf1 ip4:198.51.100.0/24 ~all`. What is the result for a client at 192.0.2.10?',
      options: [
        { id: 'a', text: 'pass', correct: false, explanation: 'The client is outside 198.51.100.0/24, so the ip4 mechanism does not match.' },
        { id: 'b', text: 'fail', correct: false, explanation: 'A fail would require the `-` qualifier on the matching mechanism; here `all` carries `~`.' },
        { id: 'c', text: 'softfail', correct: true, explanation: 'Correct. Only `~all` matches, and the `~` qualifier produces softfail.' },
        { id: 'd', text: 'neutral', correct: false, explanation: 'Neutral would come from `?all` or from no mechanism matching with no `all` at all.' },
      ],
    },
    {
      id: 'soc-ch09-q3',
      question: 'Which situation produces an SPF `permerror`?',
      options: [
        { id: 'a', text: 'The DNS server times out during lookup', correct: false, explanation: 'A transient DNS failure produces temperror, not permerror.' },
        { id: 'b', text: 'The domain publishes no SPF record', correct: false, explanation: 'No record produces the result none.' },
        { id: 'c', text: 'Evaluation requires more than 10 DNS-querying terms', correct: true, explanation: 'Correct. RFC 7208 limits include, a, mx, ptr, exists and redirect to 10 in total; exceeding it is a permerror.' },
        { id: 'd', text: 'The client IP is not listed and the record ends with -all', correct: false, explanation: 'That is an ordinary fail result.' },
      ],
    },
    {
      id: 'soc-ch09-q4',
      question: 'A newsletter from Fabrikam shows `spf=fail` and `dkim=pass header.d=fabrikam.example` at your gateway, and the hop before your gateway is a university alumni forwarding service. What is the most likely explanation?',
      options: [
        { id: 'a', text: 'The message was forwarded, so the final hop came from an IP that Fabrikam’s SPF record does not list', correct: true, explanation: 'Correct. Forwarding changes the connecting IP but leaves the DKIM signature intact, a classic and benign pattern.' },
        { id: 'b', text: 'The DKIM signature must be forged because SPF failed', correct: false, explanation: 'SPF and DKIM are independent. A DKIM pass is a cryptographic verification and is not undermined by an SPF fail.' },
        { id: 'c', text: 'Fabrikam’s SPF record must contain a syntax error', correct: false, explanation: 'A syntax error would produce permerror, not fail.' },
        { id: 'd', text: 'The message must be a spoof because any SPF fail indicates spoofing', correct: false, explanation: 'SPF fails are common for legitimate forwarded mail; context matters.' },
      ],
    },
    {
      id: 'soc-ch09-q5',
      question: 'Where is the SPF check performed when the SMTP reverse-path is null (`MAIL FROM:<>`)?',
      options: [
        { id: 'a', text: 'It is skipped and always returns none', correct: false, explanation: 'RFC 7208 does not skip the check; it substitutes an identity.' },
        { id: 'b', text: 'Against `postmaster@` the HELO domain', correct: true, explanation: 'Correct. With a null reverse-path, the MAIL FROM check uses postmaster plus the HELO identity.' },
        { id: 'c', text: 'Against the header From domain', correct: false, explanation: 'SPF never uses the header From.' },
        { id: 'd', text: 'Against the recipient’s own domain', correct: false, explanation: 'The recipient domain plays no part in the sender’s SPF evaluation.' },
      ],
    },
    {
      id: 'soc-ch09-q6',
      question: 'Which case-note wording best reflects SPF evidence?',
      options: [
        { id: 'a', text: '“SPF passed, so the sender is verified.”', correct: false, explanation: 'This overstates the evidence: it omits which domain passed and implies the visible sender was verified.' },
        { id: 'b', text: '“Our gateway reported SPF pass for envelope domain mailer.example; not aligned with From domain northwind-bank.example.”', correct: true, explanation: 'Correct. It records provenance, the checked identity and the alignment relationship.' },
        { id: 'c', text: '“SPF is irrelevant and was not reviewed.”', correct: false, explanation: 'SPF is relevant evidence when correctly interpreted; ignoring it loses information.' },
        { id: 'd', text: '“The Received-SPF header lower in the message said pass, so the message is authentic.”', correct: false, explanation: 'Lower Received-SPF headers may be forged and an SPF pass does not prove authenticity.' },
      ],
    },
    {
      id: 'soc-ch09-q7',
      question: 'Why does RFC 9989 require domains publishing `p=reject` to apply DKIM signatures rather than rely on SPF alone?',
      options: [
        { id: 'a', text: 'Because SPF is deprecated', correct: false, explanation: 'SPF is not deprecated; RFC 7208 is a current Standards Track specification.' },
        { id: 'b', text: 'Because SPF results do not survive forwarding, whereas DKIM signatures usually do', correct: true, explanation: 'Correct. Indirect mail flows change the connecting IP, so an SPF-only domain will see legitimate forwarded mail fail DMARC.' },
        { id: 'c', text: 'Because DKIM checks the visible From address and SPF does not', correct: false, explanation: 'DKIM checks the signing domain, not the From address; alignment links either to the From domain.' },
        { id: 'd', text: 'Because receivers ignore SPF when DMARC is present', correct: false, explanation: 'DMARC uses SPF as one of its two authentication mechanisms.' },
      ],
    },
  ],
  summaryPoints: [
    'SPF authorises hosts to use a domain in the SMTP envelope (MAIL FROM, HELO); it does not evaluate the visible From.',
    'Records are single TXT records starting `v=spf1`; mechanisms are evaluated left to right and the first match decides.',
    'Seven results exist: pass, fail, softfail, neutral, none, temperror and permerror – each has a distinct investigative meaning.',
    'More than 10 DNS-querying terms, or more than two void lookups, produce permerror.',
    'Forwarding and mailing lists commonly break SPF for legitimate mail; DKIM usually survives.',
    'Rely only on SPF results added by your own trusted infrastructure, and record provenance and the checked domain in case notes.',
  ],
  references: [
    { title: 'RFC 7208 – Sender Policy Framework (SPF), Version 1', url: 'https://www.rfc-editor.org/rfc/rfc7208.html', publisher: 'RFC Editor', note: 'Record syntax, check_host(), results, DNS limits and Received-SPF.' },
    { title: 'RFC 9989 – Domain-Based Message Authentication, Reporting, and Conformance (DMARC)', url: 'https://www.rfc-editor.org/rfc/rfc9989.html', publisher: 'RFC Editor', note: 'Section 7.1 discusses SPF-specific issues in DMARC deployments.' },
    { title: 'RFC 7960 – Interoperability Issues between DMARC and Indirect Email Flows', url: 'https://www.rfc-editor.org/rfc/rfc7960.html', publisher: 'RFC Editor', note: 'Why forwarding and lists break SPF.' },
    { title: 'NIST SP 800-177 Rev. 1 – Trustworthy Email', url: 'https://csrc.nist.gov/pubs/sp/800/177/r1/final', publisher: 'NIST' },
    { title: 'Set up SPF', url: 'https://support.google.com/a/answer/33786', publisher: 'Google Workspace Admin Help' },
    { title: 'Email security and anti-spoofing', url: 'https://www.ncsc.gov.uk/collection/email-security-and-anti-spoofing', publisher: 'NCSC (UK)' },
  ],
  analyserLinks: [
    { label: 'SPF after forwarding', description: 'See an SPF fail caused by a forwarder while DKIM still passes.', section: 'authentication', sampleId: 'forwarded-spf' },
    { label: 'Suspicious envelope sender', description: 'Compare Return-Path, the SPF-checked domain and the visible From.', section: 'identity', sampleId: 'suspicious-return-path' },
    { label: 'Misconfigured authentication', description: 'Explore how configuration errors appear in reported results.', section: 'authentication', sampleId: 'auth-misconfiguration' },
  ],
}

export default chapter
