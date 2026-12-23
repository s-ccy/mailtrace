import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch12',
  pathId: 'soc',
  number: 12,
  title: 'Authentication-Results and Received-SPF',
  summary: 'Read Authentication-Results (RFC 8601) and Received-SPF (RFC 7208) header fields precisely, decide which instances to trust using the authentication service identifier and your trust boundary, and recognise forged or vendor-specific results.',
  audience: 'SOC analysts and incident responders who rely on reported authentication results when triaging email.',
  difficulty: 'advanced',
  estimatedMinutes: 35,
  introduction: [
    'In most investigations you will not run SPF, DKIM or DMARC yourself. Your mail gateway did that at the moment of delivery, with the live SMTP connection and the DNS state of that instant, and wrote down its conclusions in header fields. The two standard places for those conclusions are **Authentication-Results** (RFC 8601) and **Received-SPF** (RFC 7208 section 9.1).',
    'These fields are extremely useful – and they are only text. Any system that handles a message can write them, including the sender. A phishing message can arrive already carrying `Authentication-Results: mx.northwind-bank.example; spf=pass; dkim=pass; dmarc=pass`. Nothing about the syntax distinguishes a forged field from a genuine one. What distinguishes them is *who added the field and where it sits relative to your trust boundary*.',
    'This chapter teaches you to read both fields precisely, to identify the one instance that your own infrastructure wrote, and to treat everything else as a claim. It also covers vendor extensions that appear in real headers and how to describe reported results honestly in a case record.',
  ],
  objectives: [
    'Parse an Authentication-Results field into its authentication service identifier, methods, results, reasons and properties.',
    'Explain the meaning of common properties such as `smtp.mailfrom`, `smtp.helo`, `header.d`, `header.s`, `header.i`, `header.from` and `policy.*`.',
    'Read a Received-SPF field and map its keys to SPF evaluation inputs.',
    'Decide which Authentication-Results instances to trust, using the authserv-id, header position and your trust boundary.',
    'Recognise forged, stale or vendor-specific results and record result provenance correctly.',
  ],
  prerequisites: [
    'Path C chapter 8 (trust boundaries in email headers).',
    'Path C chapters 9–11 (SPF, DKIM and DMARC).',
  ],
  sections: [
    {
      id: 'ar-structure',
      title: 'Structure of Authentication-Results',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'RFC 8601 defines Authentication-Results as a header field that an **authentication service** – usually a border MTA or a filtering gateway – adds to report the results of the checks it performed. Its structure is: the **authserv-id** (an identifier for the service, usually a host or domain name), an optional version, and then a semicolon-separated list of results. Each result has a **method**, a **result** value, an optional **reason**, an optional comment in parentheses, and zero or more **properties** of the form `ptype.property=value`.',
        },
        {
          type: 'example',
          title: 'A synthetic Authentication-Results field, annotated',
          text: 'Contoso’s border gateway added this field. Indented lines are folded continuations of the same field.',
          code: [
            'Authentication-Results: mx1.contoso.example;',
            '    spf=pass (mx1.contoso.example: 198.51.100.40 is permitted) smtp.mailfrom=bounce.fabrikam.example;',
            '    dkim=pass header.d=fabrikam.example header.s=s2026 header.b=dzdVyOfA;',
            '    dmarc=pass policy.dmarc=quarantine header.from=fabrikam.example;',
            '    iprev=pass policy.iprev=198.51.100.40 (out-3.mailer.fabrikam.example)',
            '',
            'authserv-id     : mx1.contoso.example',
            'method=result   : spf=pass, dkim=pass, dmarc=pass, iprev=pass',
            'properties      : smtp.mailfrom, header.d, header.s, header.b, policy.dmarc, header.from, policy.iprev',
          ].join('\n'),
        },
        {
          type: 'table',
          caption: 'Common methods and properties',
          headers: ['Method', 'Typical properties', 'What the property identifies'],
          rows: [
            ['spf', '`smtp.mailfrom`, `smtp.helo`', 'The envelope identity SPF evaluated.'],
            ['dkim', '`header.d`, `header.i`, `header.s`, `header.b`', 'The signing domain, agent identifier, selector and the start of the signature (to distinguish multiple signatures).'],
            ['dmarc', '`header.from`, `policy.dmarc`', 'The Author Domain and, under RFC 9989, the evaluated policy applied or to be applied.'],
            ['arc', '`header.oldest-pass`, `smtp.remote-ip`', 'ARC chain details (RFC 8617; see chapter 13).'],
            ['iprev', '`policy.iprev`', 'The client IP checked for matching forward and reverse DNS.'],
            ['auth', '`smtp.auth`', 'The identity used for SMTP AUTH – relevant for mail submitted by your own users.'],
          ],
        },
        {
          type: 'paragraph',
          text: 'Result values depend on the method. For SPF they are the seven SPF results; for DKIM they are `pass`, `fail`, `neutral`, `policy`, `none`, `temperror` and `permerror`; for DMARC they include `pass`, `fail`, `none`, `temperror` and `permerror`. The special result `none` as the only entry (for example `Authentication-Results: mx1.contoso.example; none`) means no authentication was performed. RFC 8601 also states that results reported using unknown property types must not be used in making decisions.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Comments are for humans',
          text: 'Text in parentheses – such as `(198.51.100.40 is permitted)` or `(body hash did not verify)` – is a comment. It often contains the most useful explanation, but it has no standardised format and tools should not depend on it.',
        },
      ],
    },
    {
      id: 'received-spf',
      title: 'The Received-SPF field',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Before Authentication-Results was widely adopted, SPF verifiers recorded their results in **Received-SPF**, defined in RFC 7208 section 9.1. It is a trace field and should be prepended above the Received field generated by the same receiver. Many systems still add it, sometimes alongside Authentication-Results. It begins with the result, followed by an optional comment and a list of keys.',
        },
        {
          type: 'example',
          title: 'A synthetic Received-SPF field',
          text: 'The keys record the inputs to the SPF evaluation, which lets an analyst check consistency with the Received chain.',
          code: [
            'Received-SPF: softfail (mx1.contoso.example: domain of transitioning',
            '    billing@fabrikam.example does not designate 203.0.113.61 as permitted sender)',
            '    receiver=mx1.contoso.example; client-ip=203.0.113.61;',
            '    envelope-from="billing@fabrikam.example"; helo=relay.partner.example;',
            '    identity=mailfrom; mechanism="~all";',
          ].join('\n'),
        },
        {
          type: 'table',
          caption: 'Received-SPF keys (RFC 7208 section 9.1)',
          headers: ['Key', 'Meaning', 'Cross-check against'],
          rows: [
            ['`client-ip`', 'IP address of the SMTP client.', 'The IP in the Received field added by the same receiver.'],
            ['`envelope-from`', 'The envelope sender mailbox.', '`Return-Path:` at delivery.'],
            ['`helo`', 'The HELO/EHLO name given by the client.', 'The `from` clause of the matching Received field.'],
            ['`identity`', 'Which identity was checked: `mailfrom` or `helo`.', 'Whether the result can contribute to DMARC (only `mailfrom` can).'],
            ['`receiver`', 'Host name of the SPF verifier.', 'Your list of trusted gateways.'],
            ['`mechanism`', 'The mechanism that matched, or `default`.', 'The published SPF record, if you look it up later.'],
            ['`problem`', 'Details of an error.', 'Explains temperror and permerror results.'],
          ],
        },
      ],
    },
    {
      id: 'trusting-results',
      title: 'Which results can you trust?',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'RFC 8601 is candid about the weakness of the field: it is not itself authenticated. Its defence is procedural. Section 5 requires any conforming MTA to delete (or otherwise obscure) instances that claim, through their authserv-id, to have been added inside its trust boundary but that did not arrive directly from another trusted MTA. A border MTA may simply remove all incoming instances. In other words, your own infrastructure is expected to strip forged copies bearing *your* identifier – but it is under no obligation to remove copies bearing *other* identifiers, which is why they so often survive to the mailbox.',
        },
        {
          type: 'diagram',
          title: 'Deciding whether to rely on an Authentication-Results field',
          description: 'A decision sequence for each Authentication-Results (or Received-SPF) instance in a message.',
          steps: [
            { label: 'List every instance', detail: 'Note each field’s position in the header block (top = most recent) and its authserv-id or receiver.' },
            { label: 'Is the authserv-id one of yours?', detail: 'Compare with the documented identifiers of your own gateways and mailbox platform. If not, it is a third-party claim.' },
            { label: 'Is it above your trust boundary?', detail: 'It should sit above (newer than) the Received field in which your border MTA accepted the message from the internet.' },
            { label: 'Is it consistent?', detail: 'Client IP, HELO and envelope sender should match the Received and Return-Path fields written by the same system.' },
            { label: 'Rely on it as reported', detail: 'Record it as “reported by <authserv-id>”, with its position. Treat all other instances as unverified claims or, at most, corroborating context.' },
          ],
        },
        {
          type: 'example',
          title: 'A forged result below the trust boundary',
          text: 'The bottom Authentication-Results field claims to have been written by the impersonated bank’s own server. It sits below Contoso’s border Received field, so it was present when the message arrived from the internet. The authoritative field is the top one.',
          code: [
            'Authentication-Results: mx1.contoso.example;',
            '    spf=pass smtp.mailfrom=notices.nwb-alerts.example;',
            '    dkim=none; dmarc=fail header.from=northwind-bank.example',
            'Received: from mail.nwb-alerts.example (mail.nwb-alerts.example [203.0.113.45])',
            '    by mx1.contoso.example with ESMTPS; Tue, 22 Dec 2026 07:41:03 +0000',
            '--------------------------- trust boundary ---------------------------',
            'Authentication-Results: mx.northwind-bank.example;',
            '    spf=pass; dkim=pass header.d=northwind-bank.example; dmarc=pass',
            'From: Northwind Bank <security@northwind-bank.example>',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Position is not proof',
          text: 'An attacker cannot insert a field *above* your border MTA’s Received field, because your systems add those later. But internal systems that do not strip headers, mail forwarded by users, and messages pasted as text all destroy the positional guarantee. Treat pasted or user-forwarded headers as lower-quality evidence and obtain the original from the mailbox or gateway where possible.',
        },
        {
          type: 'paragraph',
          text: 'There is one legitimate case for trusting an external Authentication-Results field: when you have deliberately decided to trust an upstream service, such as a third-party filtering provider that receives your mail before your own servers. In that case, document the provider’s authserv-id as part of your trust boundary, and expect your systems not to strip its results. RFC 8601 explicitly allows this arrangement.',
        },
      ],
    },
    {
      id: 'multiple-and-vendor',
      title: 'Multiple instances, vendor extensions and stale results',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'A single message often carries several Authentication-Results fields from different stages: a cloud filtering service, an on-premises gateway, the mailbox platform, and – for forwarded or list mail – every earlier receiver. Results can legitimately disagree. A list server may have recorded `dkim=pass` for the original author’s signature, while your gateway records `dkim=fail` because the list then added a footer. The disagreement is informative: it tells you where in the path the change happened.',
        },
        {
          type: 'list',
          items: [
            '**Vendor methods and values.** Large providers add non-standard information. Microsoft 365, for example, documents a `compauth` composite authentication result with a reason code, a `dmarc=bestguesspass` value used when the domain publishes no DMARC record but the message would have passed had one existed, and an `action=` value. These are vendor conventions, not RFC 8601 registrations; interpret them using the vendor’s documentation.',
            '**ARC-Authentication-Results.** Fields with the `ARC-` prefix are copies of results sealed into an ARC set by an intermediary (chapter 13). They follow the same syntax but carry an `i=` instance number.',
            '**X- headers.** Fields such as `X-Spam-Status` or gateway-specific verdict headers are entirely proprietary. They can be useful for reconstructing what a filter decided, but they are as forgeable as any other field when they appear below your trust boundary.',
            '**Stale results.** Results reflect DNS and keys *at delivery time*. If the sending domain later changes its SPF record, rotates a DKIM key or publishes DMARC, your recorded results do not change. Conversely, a later independent check may give a different answer for reasons that have nothing to do with the original message.',
          ],
        },
        {
          type: 'table',
          caption: 'Recording provenance in case notes',
          headers: ['Source type', 'Meaning', 'Example wording'],
          rows: [
            ['Reported (trusted)', 'Written by your own infrastructure above the trust boundary.', '“mx1.contoso.example reported dmarc=fail for header.from=northwind-bank.example.”'],
            ['Reported (untrusted)', 'Written by a system outside the trust boundary; may be forged.', '“A lower field claiming to be from mx.northwind-bank.example asserts dkim=pass; unverified.”'],
            ['Independently verified', 'You re-ran the check yourself, e.g. a DKIM signature against the currently published key.', '“DKIM signature d=fabrikam.example s=s2026 verified with the key retrieved via DoH on 22/12/2026.”'],
            ['Inferred', 'Concluded from other evidence without a direct check.', '“SPF alignment inferred from smtp.mailfrom sharing the Organizational Domain.”'],
            ['Unavailable', 'No result could be obtained.', '“No Authentication-Results from our gateway: message was supplied as pasted text.”'],
          ],
        },
      ],
    },
    {
      id: 'triage-workflow',
      title: 'A practical reading workflow',
      level: 'core',
      blocks: [
        {
          type: 'list',
          ordered: true,
          items: [
            'Obtain the message in its original form (`.eml`, attachment-forward or export from the mail platform) so that header order is preserved.',
            'Find the topmost Received field written by your border infrastructure. Everything below it arrived from outside.',
            'Locate the Authentication-Results field written by that infrastructure (usually immediately above or below its Received field, depending on product).',
            'Extract each method, result and property. Write down `smtp.mailfrom`, every `header.d`/`header.s` pair, and `header.from`.',
            'Cross-check: does `smtp.mailfrom` match Return-Path? Does `header.from` match the visible From? Does the client IP match the border Received field?',
            'Note any additional instances and classify them as trusted upstream, untrusted claim, or ARC copy.',
            'Summarise the authentication picture in one sentence that includes provenance, the aligned or unaligned identities and the DMARC outcome.',
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Know your own identifiers',
          text: 'A SOC should maintain a short, current list of the authserv-ids its own infrastructure uses – for each gateway, cloud filter and mailbox platform – and of the header positions where they appear. Without it, analysts cannot reliably separate trusted results from claims.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'Authentication-Results', definition: 'A header field (RFC 8601) in which an authentication service records the results of SPF, DKIM, DMARC and other checks.', glossaryId: 'authentication-results' },
    { term: 'authserv-id', definition: 'The identifier at the start of an Authentication-Results field naming the service that performed the checks.' },
    { term: 'Received-SPF', definition: 'A trace header field defined in RFC 7208 recording an SPF result and its inputs (client-ip, envelope-from, helo, identity).' },
    { term: 'Property (ptype.property)', definition: 'A key such as smtp.mailfrom or header.d that identifies what a method evaluated.' },
    { term: 'Trust boundary', definition: 'The point in the header block above which fields were added by systems you trust; fields below it may be forged.', glossaryId: 'trust-boundary' },
    { term: 'Provenance', definition: 'Where an authentication result came from: reported by a trusted system, reported by an untrusted one, independently verified, inferred or unavailable.' },
    { term: 'iprev', definition: 'An authentication method that checks whether the client IP’s reverse DNS name resolves back to the same IP.' },
    { term: 'ARC', definition: 'Authenticated Received Chain (RFC 8617), which preserves earlier authentication results across intermediaries.', glossaryId: 'arc' },
  ],
  misconceptions: [
    {
      misconception: 'Any Authentication-Results field showing pass means the message was authenticated.',
      correction: 'The field is unauthenticated text. Only instances written by your own trusted infrastructure, above the trust boundary, are reliable.',
    },
    {
      misconception: 'If two Authentication-Results fields disagree, one of them must be forged.',
      correction: 'Different receivers at different points in the path legitimately reach different results, for example before and after a list adds a footer.',
    },
    {
      misconception: 'Received-SPF and Authentication-Results show the result for the visible From address.',
      correction: 'SPF results concern the envelope MAIL FROM or HELO identity. Only the dmarc method reports on the From domain (header.from).',
    },
    {
      misconception: 'Vendor results such as compauth or bestguesspass are part of the standard.',
      correction: 'They are vendor-specific extensions. Interpret them with the vendor’s documentation and do not assume other systems produce them.',
    },
  ],
  exercise: {
    title: 'Separating evidence from claims',
    scenario: 'A user reports an email that appears to come from `Fabrikam Accounts <accounts@fabrikam.example>`. The header block contains, from top to bottom: (1) `Authentication-Results: mx1.contoso.example; spf=softfail smtp.mailfrom=fabrikam.example; dkim=none; dmarc=fail header.from=fabrikam.example`; (2) a Received field showing mx1.contoso.example accepting from `[192.0.2.150]` with HELO `mail.fabrikam.example`; (3) `Received-SPF: pass receiver=mail.fabrikam.example; client-ip=198.51.100.40; envelope-from="accounts@fabrikam.example"`; (4) `Authentication-Results: mail.fabrikam.example; dkim=pass header.d=fabrikam.example`.',
    tasks: [
      'Which fields are within your trust boundary?',
      'What is inconsistent between field (2) and field (3)?',
      'How would you describe the authentication evidence in a case note?',
      'What does the HELO name tell you?',
    ],
    solution: [
      'Fields (1) and (2), written by mx1.contoso.example. Fields (3) and (4) were present when the message arrived from 192.0.2.150 and are untrusted claims.',
      'Field (3) claims the SPF client was 198.51.100.40, but Contoso’s gateway recorded the actual connecting client as 192.0.2.150. A claimed pass for a different IP says nothing about this delivery.',
      'Example: “mx1.contoso.example reported SPF softfail for fabrikam.example from 192.0.2.150, no DKIM signature and DMARC fail for header.from fabrikam.example. Lower Received-SPF and Authentication-Results fields claiming passes are below the trust boundary and inconsistent with the observed client IP; treated as forged.”',
      'Very little. The HELO name is chosen by the client and is not verified unless SPF HELO checks or iprev confirm it. Here it claims to be a Fabrikam server while the IP is not authorised by Fabrikam’s SPF record.',
    ],
    analyserLink: {
      label: 'Analyse authentication provenance',
      description: 'Open the authentication section to see which results the analyser treats as trusted and which as claims.',
      section: 'authentication',
      sampleId: 'spoofed-bank',
    },
  },
  quiz: [
    {
      id: 'soc-ch12-q1',
      question: 'In `Authentication-Results: mx1.contoso.example; dkim=pass header.d=fabrikam.example`, what is `mx1.contoso.example`?',
      options: [
        { id: 'a', text: 'The DKIM signing domain', correct: false, explanation: 'The signing domain is given by header.d.' },
        { id: 'b', text: 'The authentication service identifier of the system that performed the checks', correct: true, explanation: 'Correct. The authserv-id names the reporting service.' },
        { id: 'c', text: 'The envelope sender domain', correct: false, explanation: 'The envelope domain would appear as smtp.mailfrom in an spf result.' },
        { id: 'd', text: 'The recipient’s mailbox', correct: false, explanation: 'Recipients are not recorded in Authentication-Results.' },
      ],
    },
    {
      id: 'soc-ch12-q2',
      question: 'Which property identifies the domain evaluated by DMARC?',
      options: [
        { id: 'a', text: '`smtp.mailfrom`', correct: false, explanation: 'smtp.mailfrom is the SPF-checked envelope identity.' },
        { id: 'b', text: '`header.d`', correct: false, explanation: 'header.d is the DKIM signing domain.' },
        { id: 'c', text: '`header.from`', correct: true, explanation: 'Correct. dmarc results carry header.from, the Author Domain.' },
        { id: 'd', text: '`smtp.helo`', correct: false, explanation: 'smtp.helo is the HELO identity, which DMARC does not use.' },
      ],
    },
    {
      id: 'soc-ch12-q3',
      question: 'What does RFC 8601 require an MTA to do with incoming Authentication-Results fields that claim its own authserv-id?',
      options: [
        { id: 'a', text: 'Keep them, because they may be useful', correct: false, explanation: 'Keeping them would let senders forge results that appear to be from your infrastructure.' },
        { id: 'b', text: 'Delete or otherwise obscure them unless they came directly from another trusted MTA', correct: true, explanation: 'Correct. Section 5 requires removal of such forged instances.' },
        { id: 'c', text: 'Re-sign them with DKIM', correct: false, explanation: 'Signing is optional for trusted upstream results and is not the required handling of forged ones.' },
        { id: 'd', text: 'Reject the message', correct: false, explanation: 'Rejection is not required; removal is.' },
      ],
    },
    {
      id: 'soc-ch12-q4',
      question: 'A `Received-SPF` field lists `client-ip=198.51.100.40`, but your border Received field shows the client was 203.0.113.9. What should you conclude?',
      options: [
        { id: 'a', text: 'The SPF result applies to this delivery', correct: false, explanation: 'The IPs differ, so the result does not describe the connection your gateway saw.' },
        { id: 'b', text: 'The field describes a different hop or was forged, and should not be relied on for this delivery', correct: true, explanation: 'Correct. Results must be consistent with the connection your trusted system observed.' },
        { id: 'c', text: 'Your border Received field must be wrong', correct: false, explanation: 'Your own trusted system’s record is the reference point.' },
        { id: 'd', text: 'SPF was evaluated twice and both passed', correct: false, explanation: 'Nothing indicates two evaluations by trusted systems.' },
      ],
    },
    {
      id: 'soc-ch12-q5',
      question: 'Microsoft 365 adds `compauth=pass reason=109`. How should you treat this?',
      options: [
        { id: 'a', text: 'As an RFC 8601 standard result with the same meaning everywhere', correct: false, explanation: 'compauth is a vendor extension, not a standard method.' },
        { id: 'b', text: 'As a vendor-specific composite verdict to interpret with the vendor’s documentation', correct: true, explanation: 'Correct. Use Microsoft’s documentation for reason codes.' },
        { id: 'c', text: 'As proof the message passed DMARC', correct: false, explanation: 'compauth can pass without a DMARC pass; it combines several signals.' },
        { id: 'd', text: 'As a sign of a forged header', correct: false, explanation: 'When added by your own trusted Microsoft 365 tenant it is a legitimate vendor field.' },
      ],
    },
    {
      id: 'soc-ch12-q6',
      question: 'Why is an `identity=helo` SPF pass irrelevant to DMARC?',
      options: [
        { id: 'a', text: 'Because DMARC uses only the SPF result for the MAIL FROM identity', correct: true, explanation: 'Correct. RFC 9989 relies solely on SPF validation of the MAIL FROM identity.' },
        { id: 'b', text: 'Because HELO results are always forged', correct: false, explanation: 'HELO checks are legitimate; they simply do not feed DMARC.' },
        { id: 'c', text: 'Because DMARC ignores SPF entirely', correct: false, explanation: 'DMARC uses SPF; it just uses the MAIL FROM identity only.' },
        { id: 'd', text: 'Because HELO names are case-sensitive', correct: false, explanation: 'Domain names are compared case-insensitively; this is not the reason.' },
      ],
    },
    {
      id: 'soc-ch12-q7',
      question: 'Which case note best expresses provenance?',
      options: [
        { id: 'a', text: '“Authentication passed.”', correct: false, explanation: 'It does not say which method, which domain, or who reported it.' },
        { id: 'b', text: '“The email header says DKIM is fine.”', correct: false, explanation: 'Vague and silent about which header and which signing domain.' },
        { id: 'c', text: '“mx1.contoso.example (trusted border) reported dkim=pass header.d=fabrikam.example; dmarc=pass header.from=fabrikam.example.”', correct: true, explanation: 'Correct. It names the reporter, its trust status, the methods and the domains.' },
        { id: 'd', text: '“All Authentication-Results fields agree, so it is legitimate.”', correct: false, explanation: 'Agreement among untrusted fields is not evidence, and authentication does not equal legitimacy.' },
      ],
    },
  ],
  summaryPoints: [
    'Authentication-Results (RFC 8601) records method=result pairs with properties under an authserv-id; Received-SPF (RFC 7208) records SPF results and inputs.',
    'Both fields are unauthenticated text; trust only instances written by your own infrastructure above the trust boundary.',
    'Cross-check client IP, HELO, envelope sender and From against the Received and Return-Path fields written by the same system.',
    'Multiple instances can legitimately disagree and reveal where a message was modified.',
    'Vendor extensions such as compauth are not standard; interpret them with vendor documentation.',
    'Record provenance: trusted report, untrusted claim, independently verified, inferred or unavailable.',
  ],
  references: [
    { title: 'RFC 8601 – Message Header Field for Indicating Message Authentication Status', url: 'https://www.rfc-editor.org/rfc/rfc8601.html', publisher: 'RFC Editor', note: 'Syntax, methods, properties and section 5 on removing forged instances.' },
    { title: 'RFC 7208 – Sender Policy Framework (SPF), Version 1', url: 'https://www.rfc-editor.org/rfc/rfc7208.html', publisher: 'RFC Editor', note: 'Section 9.1 defines Received-SPF.' },
    { title: 'RFC 9989 – Domain-Based Message Authentication, Reporting, and Conformance (DMARC)', url: 'https://www.rfc-editor.org/rfc/rfc9989.html', publisher: 'RFC Editor', note: 'Registers the dmarc method properties header.from and policy.dmarc.' },
    { title: 'Anti-spam message headers in Microsoft 365', url: 'https://learn.microsoft.com/en-us/defender-office-365/message-headers-eop-mdo', publisher: 'Microsoft Learn', note: 'Documents vendor fields such as compauth.' },
    { title: 'RFC 8617 – The Authenticated Received Chain (ARC) Protocol', url: 'https://www.rfc-editor.org/rfc/rfc8617.html', publisher: 'RFC Editor' },
  ],
  analyserLinks: [
    { label: 'Authentication provenance', description: 'See how reported results are labelled by source and trust.', section: 'authentication', sampleId: 'legitimate-corporate' },
    { label: 'Malformed headers', description: 'Practise reading results when header fields are malformed or duplicated.', section: 'headers', sampleId: 'malformed-headers' },
    { label: 'Raw header order', description: 'Locate the trust boundary in the raw header block.', section: 'raw', sampleId: 'multi-hop-routing' },
  ],
}

export default chapter
