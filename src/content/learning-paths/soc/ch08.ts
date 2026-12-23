import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch08',
  pathId: 'soc',
  number: 8,
  title: 'Understanding Trust Boundaries in Email Headers',
  summary: 'Define where your trusted infrastructure begins, decide which header fields are evidence and which are claims, detect forged authentication results and label every conclusion with its provenance.',
  audience: 'SOC analysts, email administrators and investigators who must defend conclusions drawn from headers.',
  difficulty: 'advanced',
  estimatedMinutes: 40,
  introduction: [
    'Every earlier chapter has returned to the same caveat: a header field is only as trustworthy as the system that wrote it. This chapter turns that caveat into a method. You will learn to define your organisation’s trust boundary precisely, locate it in any message, and classify every piece of header evidence accordingly.',
    'The concept matters most for authentication. An `Authentication-Results` field saying `dmarc=pass` is decisive when your gateway wrote it and worthless when the sender did. Attackers know that analysts look for these fields, and some phishing kits insert convincing fake ones. Equally, legitimate intermediaries such as hosted gateways and forwarders produce results that you may *choose* to trust. Making those choices explicitly — and documenting them — is what distinguishes a defensible investigation from a guess.',
  ],
  objectives: [
    'Define a trust boundary in terms of systems and administrative domains you have chosen to trust.',
    'Locate the boundary in a message using MX hosts, gateway names, connecting IPs and authentication service identifiers.',
    'Classify header evidence as verified by your infrastructure, reported by a third party, inferred, or unavailable.',
    'Detect forged or misplaced Authentication-Results fields and explain RFC 8601 removal requirements.',
    'Handle multi-boundary environments: hosted gateways, cloud mailbox platforms, forwarding and ARC.',
    'Document your organisation’s boundary so that analysts apply it consistently.',
  ],
  prerequisites: [
    'Chapter 3 – Understanding Email Headers.',
    'Chapter 7 – Reconstructing Email Routing Paths.',
  ],
  sections: [
    {
      id: 'definition',
      title: 'What a trust boundary is',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'A **trust boundary** is the line between systems whose statements you accept as accurate and systems whose statements you treat as unverified claims. For inbound email, it is crossed at the moment a system you trust accepts the message from a system you do not. Everything written by trusted systems after that moment is evidence about what they observed. Everything present in the message before that moment was supplied, directly or indirectly, by the sender and whatever infrastructure they used.',
        },
        {
          type: 'paragraph',
          text: 'RFC 8601, which defines `Authentication-Results`, deliberately does not give a formal definition of the trust boundary (section 1.2). It leaves each organisation to decide which hosts it trusts. That flexibility is realistic — organisations use contracted gateways, cloud mailbox providers and partner relays — but it means the boundary is a *configuration decision* you must make and document, not something the headers announce.',
        },
        {
          type: 'diagram',
          title: 'Evidence on each side of the boundary',
          description: 'Header fields arranged by position, showing which side of the trust boundary they fall on for an inbound message.',
          steps: [
            { label: 'Fields added by internal systems after acceptance', detail: 'Internal Received hops, Return-Path, vendor verdict fields. Trusted if your systems are configured to remove spoofed copies.' },
            { label: 'Authentication-Results written by your border', detail: 'Identified by your authentication service identifier. Trusted evidence of what your border evaluated.' },
            { label: 'BOUNDARY: Received field written by your border', detail: 'Records the external connecting IP. The IP is evidence; the EHLO name in it is a claim.' },
            { label: 'Fields present on arrival', detail: 'Sender-side Received fields, DKIM-Signature, ARC sets, any Authentication-Results from elsewhere. Claims, except where cryptographically verified.' },
            { label: 'Author fields', detail: 'From, Reply-To, Subject, Date, Message-ID. Claims; DMARC tells you whether the From domain authorised them.' },
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Cryptography crosses the boundary',
          text: 'A DKIM signature is created outside your boundary but can be *verified* inside it. When your border verifies a DKIM signature and records `dkim=pass`, you gain trusted evidence that the signing domain took responsibility for the signed fields and body. That is why DKIM survives situations, such as forwarding, where IP-based checks fail.',
        },
      ],
    },
    {
      id: 'locating',
      title: 'Locating the boundary in a message',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'To find the boundary reliably you need reference data about your own environment. With it, the search is mechanical.',
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'List the host names that receive your inbound mail: your MX targets, your hosted gateway’s inbound hosts, and your mailbox platform’s front-end hosts.',
            'List the **authentication service identifiers** (authserv-ids) your systems put at the start of `Authentication-Results`, such as `mx1.contoso.example` or a provider-specific value.',
            'Scan Received fields from the top down. Pass through internal hops until you reach the first field whose `by` host is one of your receiving hosts and whose `from` address is external. That is the boundary hop.',
            'Confirm that the `Authentication-Results` you intend to rely on carries one of your authserv-ids and sits *above* the boundary hop.',
            'Record the connecting IP from the boundary hop. This is the most reliable network indicator in the message.',
          ],
        },
        {
          type: 'example',
          title: 'A forged result below the boundary',
          text: 'The sender inserted an `Authentication-Results` field claiming to be from `mx1.contoso.example` with `dmarc=pass`. The genuine field written by the border appears above the boundary hop and reports `dmarc=fail`. A conforming border would have removed the forged copy (RFC 8601 section 5); this one did not, which is itself a configuration finding.',
          code: [
            'Authentication-Results: mx1.contoso.example;            <- genuine (above boundary)',
            '        spf=fail smtp.mailfrom=northwind-bank.example;',
            '        dkim=none;',
            '        dmarc=fail (p=quarantine) header.from=northwind-bank.example',
            'Received: from relay7.bulk-host.test (relay7.bulk-host.test [203.0.113.45])',
            '        by mx1.contoso.example with ESMTP id 5KQ2;    <- BOUNDARY',
            '        Wed, 16 Dec 2026 08:01:12 +0000',
            'Authentication-Results: mx1.contoso.example;            <- forged (below boundary)',
            '        spf=pass smtp.mailfrom=northwind-bank.example;',
            '        dkim=pass header.d=northwind-bank.example;',
            '        dmarc=pass header.from=northwind-bank.example',
            'Received: from mail.northwind-bank.example (mail.northwind-bank.example [198.51.100.5])',
            '        by relay7.bulk-host.test; Wed, 16 Dec 2026 08:01:09 +0000   <- unverified claim',
            'From: Northwind Bank <alerts@northwind-bank.example>',
          ].join('\n'),
        },
        {
          type: 'paragraph',
          text: 'Notice how convincing the lower part looks in isolation: a hop from the bank’s own mail server and a passing DMARC result. Only position relative to the boundary reveals the truth. Tools that simply take the first or last `Authentication-Results` field, or that do not know your authserv-ids, can be misled.',
        },
      ],
    },
    {
      id: 'provenance',
      title: 'Provenance: labelling every conclusion',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Once you know where the boundary is, label every authentication conclusion with its **provenance** — how you know it. MailTrace uses four labels, and they work equally well in written reports.',
        },
        {
          type: 'table',
          caption: 'Provenance labels',
          headers: ['Label', 'Meaning', 'Example'],
          rows: [
            ['Reported', 'A result stated in a header field by some system, taken at face value', '`dmarc=pass` in an Authentication-Results field. Its value depends on who wrote it: your border (strong) or an unknown party (weak).'],
            ['Independently verified', 'You (or your tool) re-performed the check yourself', 'A DKIM signature verified against the public key retrieved from DNS during your analysis, on an unmodified copy of the message.'],
            ['Inferred', 'A conclusion drawn from other evidence without a direct check', '“SPF probably failed because the boundary IP belongs to a forwarder.”'],
            ['Unavailable', 'The evidence needed is missing', 'No Authentication-Results from your systems in a headers-only copy pasted by a user.'],
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Re-verification has limits too',
          text: 'Re-checking SPF later uses today’s DNS records, not those at delivery time, and the connecting IP must come from your trusted boundary hop. Re-verifying DKIM requires the exact original bytes; any modification in transit or in evidence handling can cause a failure that did not occur at delivery. State these limits when you report independently verified results.',
        },
      ],
    },
    {
      id: 'multi-boundary',
      title: 'Multi-boundary environments',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Few organisations have a single, simple boundary. Common architectures create several layers, each of which may write its own results.',
        },
        {
          type: 'list',
          items: [
            '**Hosted security gateway in front of a cloud mailbox.** The gateway is the true border; it sees the sender’s IP. The mailbox platform sees the gateway’s IP and, unless configured to recognise the gateway (often called enhanced filtering or connector configuration), may evaluate SPF against the gateway and record misleading failures. Trust the gateway’s results for sender authentication, and understand what the platform’s results represent.',
            '**Several internal authentication services.** Each may add an `Authentication-Results` field with a different authserv-id. Document all of the identifiers you trust.',
            '**Forwarding into your environment.** Your border sees the forwarder’s IP. SPF reflects the forwarder; DKIM may survive. The forwarder’s own results (possibly in ARC headers) are third-party reports.',
            '**ARC.** An `ARC-Authentication-Results` field records results observed by an intermediary that sealed the message. RFC 8617 (experimental) lets receivers use these results when they trust the sealer. Trusting a sealer is a policy decision, like extending your boundary to that intermediary for the purpose of authentication evidence.',
            '**Internal mail.** Messages between internal users may never cross an external boundary. Their authentication results reflect internal policy, and spoofing of internal identities from outside should be caught at the border.',
          ],
        },
        {
          type: 'table',
          caption: 'Whose results should you rely on?',
          headers: ['Scenario', 'Primary authentication evidence', 'Treat as third-party report'],
          rows: [
            ['Direct delivery to your MX', 'Your border’s Authentication-Results', 'Anything from the sender side'],
            ['Hosted gateway, then cloud mailbox', 'The gateway’s results (if your platform preserves them and you trust it)', 'Results from earlier hops; platform SPF if it is not gateway-aware'],
            ['Forwarded by a known university alias service', 'Your border’s DKIM and DMARC results', 'The forwarder’s ARC results, unless you have decided to trust that sealer'],
            ['User-pasted headers with no copy of your results', 'None — provenance is “unavailable”', 'Every Authentication-Results present'],
          ],
        },
      ],
    },
    {
      id: 'evidence-chain',
      title: 'The boundary and the evidence chain',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'The message you analyse has itself crossed boundaries after delivery. A user may have forwarded it, a reporting add-in may have wrapped it, or a quarantine system may have re-encoded it. Each step can add fields or change bytes.',
        },
        {
          type: 'list',
          items: [
            'When analysing a reported message, identify which header section belongs to the original delivery and which to the report. The original is normally the embedded `message/rfc822` part.',
            'Prefer copies retrieved directly from the mailbox platform or gateway through approved tooling over copies handled by users.',
            'If a header section lacks any field from your own systems, treat all authentication results in it as unavailable or unverified — the copy may not be the delivered message.',
            'Record the path of the evidence itself (mailbox → export → case system), just as you record the path of the message.',
          ],
        },
      ],
    },
    {
      id: 'documenting-boundary',
      title: 'Documenting your organisation’s boundary',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Analysts apply the boundary consistently only if it is written down. A short reference document — maintained jointly by the SOC and the email administrators — should contain:',
        },
        {
          type: 'list',
          items: [
            'Current MX records and the inbound host names of every gateway and mailbox platform.',
            'Authentication service identifiers used by each system that writes Authentication-Results.',
            'Whether each system removes inbound Authentication-Results bearing your identifiers (and evidence that it does).',
            'Trusted ARC sealers, if any, and the rationale for trusting them.',
            'Known internal relays and application senders that submit mail internally.',
            'Expected Received field formats from each system (a sample header from each helps new analysts).',
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Test it',
          text: 'Periodically send a test message from an external account that includes a deliberately fake Authentication-Results field claiming your authserv-id, and confirm that your border removes or neutralises it. This validates the assumption that your results are trustworthy. Use only systems and accounts you are authorised to test.',
        },
      ],
    },
    {
      id: 'advanced-edge-cases',
      title: 'Advanced: edge cases and failure modes',
      level: 'advanced',
      blocks: [
        {
          type: 'list',
          items: [
            '**Shared platforms.** In multi-tenant cloud mail, another tenant’s outbound mail may traverse the same infrastructure as yours. Results reflect the platform’s view, and tenant-level configuration (for example, which domains are accepted) influences what spoofing is possible. Read your provider’s documentation on how it identifies tenants in headers.',
            '**DKIM signatures covering Authentication-Results.** RFC 8601 notes that removing a field covered by a DKIM signature invalidates that signature. Signers rarely sign these fields, but if a removal breaks a signature you will see `dkim=fail` downstream for reasons unrelated to the sender.',
            '**Internationalised authserv-ids.** For internationalised messages, RFC 8601 compares identifiers after converting A-labels to U-labels. Tools that compare strings naively may mis-identify the boundary.',
            '**Misconfigured internal relays.** An internal application server that relays external mail without passing it through the gateway creates a hidden second border. Messages through it may carry no trusted results at all.',
            '**Compromised trusted systems.** The boundary model assumes trusted systems are behaving correctly. If a gateway or mailbox platform account is compromised, fields it writes may be manipulated. That is outside header analysis; it is an incident in its own right.',
          ],
        },
        {
          type: 'paragraph',
          text: 'MITRE ATT&CK does not have a technique specifically for forging authentication headers; when you observe it in a phishing case, describe it within the context of [T1566 Phishing](https://attack.mitre.org/techniques/T1566/) as a defence-evasion attempt aimed at analysts and tools, without inventing a technique mapping.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'Trust boundary', definition: 'The point at which a message enters systems whose header statements you accept as evidence.', glossaryId: 'trust-boundary' },
    { term: 'Authentication service identifier (authserv-id)', definition: 'The first token of Authentication-Results naming the system that performed the checks; used to decide whether to trust the field.' },
    { term: 'Authentication-Results', definition: 'RFC 8601 field recording authentication outcomes as seen by the writing system.', glossaryId: 'authentication-results' },
    { term: 'Provenance', definition: 'How a conclusion is known: reported, independently verified, inferred or unavailable.' },
    { term: 'ARC', definition: 'Authenticated Received Chain (RFC 8617, experimental): signed records of authentication results observed by intermediaries.', glossaryId: 'arc' },
    { term: 'Received header', definition: 'Trace field; the one written by your border marks the boundary.', glossaryId: 'received-header' },
    { term: 'DKIM', definition: 'DomainKeys Identified Mail (RFC 6376): a domain-level signature that can be verified inside your boundary.', glossaryId: 'dkim' },
  ],
  misconceptions: [
    {
      misconception: 'Any Authentication-Results field showing `dmarc=pass` means the message passed DMARC.',
      correction: 'Only results written by systems you trust count. A sender can insert a fake field with any content, including your own authserv-id.',
    },
    {
      misconception: 'The trust boundary is always the first server my organisation physically owns.',
      correction: 'The boundary includes systems you have chosen to trust, such as contracted gateways and cloud mailbox providers. It is a documented configuration decision.',
    },
    {
      misconception: 'Re-running SPF and DKIM checks today gives the same answer as at delivery.',
      correction: 'DNS records change and evidence handling can alter bytes. Independent re-verification is valuable but must be reported with its limitations.',
    },
    {
      misconception: 'Fields below the boundary are always forged.',
      correction: 'They are unverified, not necessarily false. Most are accurate; you simply cannot rely on them without corroboration.',
    },
  ],
  exercise: {
    title: 'Find the boundary and separate evidence from claims',
    scenario: 'A user reports a bank alert. A colleague says, “It passed DMARC — I saw it in the headers.” You need to check whether that conclusion is supported.',
    tasks: [
      'Open the spoofed-bank sample in the Authentication view and then the Raw view.',
      'Using the receiving organisation’s host names, locate the boundary Received field and note the connecting IP.',
      'List every Authentication-Results field, its authserv-id and its position relative to the boundary.',
      'Decide which result is evidence and which (if any) are claims. Label each conclusion with a provenance category.',
      'Write two sentences responding to your colleague, citing the specific fields.',
      'Repeat the boundary search on the missing-received sample and explain why provenance is “unavailable” for some conclusions.',
    ],
    solution: [
      'The boundary is the lowest Received field written by the receiving organisation’s border host with an external connecting address.',
      'Only Authentication-Results above the boundary with the organisation’s authserv-id are evidence. Any result below the boundary, or from an unknown identifier, is a sender-supplied claim.',
      'In a spoofed-bank scenario, the trusted result should show DMARC failure (or no aligned pass) for the bank’s domain; a passing result, if present lower down, is not evidence.',
      'Example response: “The DMARC pass you saw is in a field below our boundary, so the sender could have written it. Our gateway’s own result, above the boundary, reports dmarc=fail for northwind-bank.example.”',
      'Where trace data or your own results are missing, you cannot locate the boundary or obtain trusted results; report authentication provenance as unavailable and request the original message from the mailbox.',
    ],
    analyserLink: {
      label: 'Open the spoofed bank sample',
      description: 'Compare authentication results and their positions relative to the boundary.',
      section: 'authentication',
      sampleId: 'spoofed-bank',
    },
  },
  quiz: [
    {
      id: 'soc-ch08-q1',
      question: 'What makes an Authentication-Results field trustworthy evidence?',
      options: [
        { id: 'a', text: 'It appears anywhere in the header section', correct: false, explanation: 'Position and writer matter; anyone can add such a field.' },
        { id: 'b', text: 'It shows a pass for all checks', correct: false, explanation: 'The content does not establish who wrote it.' },
        { id: 'c', text: 'It carries your authserv-id and sits above your boundary hop, written by a system configured to remove spoofed copies', correct: true, explanation: 'Correct. Identity of the writer and position relative to the boundary make it evidence.' },
        { id: 'd', text: 'It is the lowest Authentication-Results field', correct: false, explanation: 'The lowest is the oldest and most likely to come from outside your boundary.' },
      ],
    },
    {
      id: 'soc-ch08-q2',
      question: 'What does RFC 8601 require of a conforming MTA regarding existing Authentication-Results fields?',
      options: [
        { id: 'a', text: 'It must preserve all of them unchanged', correct: false, explanation: 'Preserving fake fields claiming your identifier would mislead downstream readers.' },
        { id: 'b', text: 'It must delete fields claiming its own authserv-id that did not come directly from another trusted MTA', correct: true, explanation: 'Correct. This is the core of RFC 8601 section 5.' },
        { id: 'c', text: 'It must sign them with DKIM', correct: false, explanation: 'Signing is optional and not required by RFC 8601.' },
        { id: 'd', text: 'It must convert them to ARC headers', correct: false, explanation: 'ARC is a separate, optional mechanism.' },
      ],
    },
    {
      id: 'soc-ch08-q3',
      question: 'Your organisation uses a hosted gateway in front of a cloud mailbox platform. The platform reports `spf=fail` with the gateway’s IP as the client. What is the most likely explanation?',
      options: [
        { id: 'a', text: 'The sender is spoofing', correct: false, explanation: 'The failure relates to the gateway IP, not the sender’s infrastructure.' },
        { id: 'b', text: 'The platform evaluated SPF against the gateway’s IP because it is not configured to recognise the gateway', correct: true, explanation: 'Correct. Rely on the gateway’s own result for the sender, and review the platform configuration.' },
        { id: 'c', text: 'The gateway modified the message body', correct: false, explanation: 'Body changes affect DKIM, not SPF.' },
        { id: 'd', text: 'SPF never works with cloud mailboxes', correct: false, explanation: 'It works when the evaluating system sees the real sending IP.' },
      ],
    },
    {
      id: 'soc-ch08-q4',
      question: 'Which provenance label fits a DKIM result you computed yourself today against the DNS key, using the original message file?',
      options: [
        { id: 'a', text: 'Reported', correct: false, explanation: 'Reported means taken from a header field written by some system.' },
        { id: 'b', text: 'Independently verified (with the caveat that DNS and bytes may differ from delivery time)', correct: true, explanation: 'Correct. You re-performed the check; report its limitations.' },
        { id: 'c', text: 'Inferred', correct: false, explanation: 'Inferred applies to conclusions drawn without a direct check.' },
        { id: 'd', text: 'Unavailable', correct: false, explanation: 'The result is available because you computed it.' },
      ],
    },
    {
      id: 'soc-ch08-q5',
      question: 'A user pastes a header section that contains no fields written by your systems. How should you treat the Authentication-Results it contains?',
      options: [
        { id: 'a', text: 'As trusted, because they look well formed', correct: false, explanation: 'Formatting says nothing about who wrote them.' },
        { id: 'b', text: 'As third-party reports or unverified claims; trusted results are unavailable', correct: true, explanation: 'Correct. Request the original from the mailbox to obtain trusted results.' },
        { id: 'c', text: 'As forged, and therefore proof of phishing', correct: false, explanation: 'Unverified is not the same as forged.' },
        { id: 'd', text: 'As independently verified', correct: false, explanation: 'Nothing has been re-verified.' },
      ],
    },
    {
      id: 'soc-ch08-q6',
      question: 'Why can DKIM provide trusted evidence even though the signature was created outside your boundary?',
      options: [
        { id: 'a', text: 'Because DKIM signatures cannot be added by attackers', correct: false, explanation: 'Anyone can add a signature for a domain they control, or a broken signature for any domain.' },
        { id: 'b', text: 'Because your border can verify it cryptographically using the signing domain’s public key', correct: true, explanation: 'Correct. Verification happens inside the boundary, so the result is your evidence.' },
        { id: 'c', text: 'Because DKIM records the sender’s IP address', correct: false, explanation: 'DKIM is independent of IP addresses.' },
        { id: 'd', text: 'Because DKIM proves the content is safe', correct: false, explanation: 'DKIM proves origin responsibility and integrity, not safety.' },
      ],
    },
  ],
  summaryPoints: [
    'The trust boundary is where your trusted systems accept a message from untrusted ones; it is a documented configuration decision.',
    'Find it using your MX and gateway host names, the boundary Received field and your authserv-ids.',
    'Only Authentication-Results above the boundary with your identifiers are evidence; forged copies below it are common.',
    'Label every conclusion as reported, independently verified, inferred or unavailable.',
    'Hosted gateways, cloud platforms, forwarding and ARC create layered boundaries that must be understood explicitly.',
    'Document and periodically test your boundary assumptions.',
  ],
  references: [
    { title: 'RFC 8601 – Message Header Field for Indicating Message Authentication Status', url: 'https://www.rfc-editor.org/rfc/rfc8601.html', publisher: 'RFC Editor', note: 'Sections 1.2 (trust boundary) and 5 (removing existing fields).' },
    { title: 'RFC 8617 – The Authenticated Received Chain (ARC) Protocol', url: 'https://www.rfc-editor.org/rfc/rfc8617.html', publisher: 'RFC Editor', note: 'Experimental.' },
    { title: 'RFC 6376 – DomainKeys Identified Mail (DKIM) Signatures', url: 'https://www.rfc-editor.org/rfc/rfc6376.html', publisher: 'RFC Editor' },
    { title: 'RFC 5321 – Simple Mail Transfer Protocol', url: 'https://www.rfc-editor.org/rfc/rfc5321.html', publisher: 'RFC Editor' },
    { title: 'NIST SP 800-177 Rev. 1 – Trustworthy Email', url: 'https://csrc.nist.gov/pubs/sp/800/177/r1/final', publisher: 'NIST' },
  ],
  analyserLinks: [
    { label: 'Authentication provenance', description: 'See how the analyser labels each result as reported, verified, inferred or unavailable.', section: 'authentication', sampleId: 'spoofed-bank' },
    { label: 'Missing trace data', description: 'Observe how absent Received fields prevent locating the boundary.', section: 'routing', sampleId: 'missing-received' },
    { label: 'Cloud platform notification', description: 'Examine layered results from a cloud mailbox platform.', section: 'authentication', sampleId: 'm365-notification' },
  ],
}

export default chapter
