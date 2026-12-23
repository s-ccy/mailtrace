import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch13',
  pathId: 'soc',
  number: 13,
  title: 'ARC and Forwarded Email Authentication',
  summary: 'Understand why forwarding, aliases and mailing lists break SPF, DKIM and DMARC, how intermediaries mitigate this, and how the experimental Authenticated Received Chain (RFC 8617) preserves earlier authentication results for receivers that choose to trust the intermediaries.',
  audience: 'SOC analysts and email engineers who must distinguish legitimate indirect mail flows from spoofing.',
  difficulty: 'advanced',
  estimatedMinutes: 35,
  introduction: [
    'Email authentication was designed around a simple picture: the author’s domain sends a message directly to the recipient’s domain. Real mail rarely behaves so neatly. Users forward work mail to personal mailboxes; universities and professional bodies offer lifelong forwarding addresses; role accounts such as `finance@` relay to whoever currently holds the role; mailing lists add footers and subject tags before redistributing messages to hundreds of subscribers.',
    'Each of these **indirect mail flows** can break the authentication results that the original author worked hard to achieve. RFC 7960 documents the interoperability problems in detail, and RFC 9989 openly acknowledges that messages relayed through mailing lists are frequently rejected because of strict DMARC policies. For a SOC, the result is a steady stream of messages that *look* like spoofing – SPF fail, DKIM fail, DMARC fail – but are entirely legitimate.',
    'This chapter explains exactly how each kind of intermediary affects SPF, DKIM and DMARC, the mitigations intermediaries commonly use, and the **Authenticated Received Chain (ARC)** defined in RFC 8617. ARC lets each intermediary record and seal the authentication results it observed, so that a later receiver can see that the message passed authentication before it was modified. ARC is an *Experimental* RFC and, as RFC 9989 notes, not yet widely relied on; understanding what it can and cannot prove is the focus here.',
  ],
  objectives: [
    'Explain how forwarding, aliases and mailing lists affect SPF, DKIM and DMARC results.',
    'Recognise common intermediary mitigations: envelope rewriting (SRS), From-header rewriting and avoiding content changes.',
    'Describe the three ARC header fields (ARC-Authentication-Results, ARC-Message-Signature, ARC-Seal) and the instance tag.',
    'Explain ARC chain validation and the meaning of `cv=none`, `cv=pass` and `cv=fail`.',
    'Explain why a valid ARC chain only matters if the receiver trusts the sealers, and use ARC evidence appropriately in triage.',
  ],
  prerequisites: [
    'Path C chapters 9–12 (SPF, DKIM, DMARC and Authentication-Results).',
    'Path C chapter 7 (reconstructing routing paths from Received fields).',
  ],
  sections: [
    {
      id: 'indirect-flows',
      title: 'How intermediaries break authentication',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'An intermediary is any system that receives a message and sends it on to a new destination, rather than delivering it to a final mailbox. RFC 5598 distinguishes simple relays from **mediators** – systems such as mailing lists that take a degree of authorship responsibility by reposting a message, possibly modified. The effect on authentication depends on two questions: does the intermediary change the *envelope*, and does it change the *content*?',
        },
        {
          type: 'table',
          caption: 'Typical effect of intermediaries on authentication at the final receiver',
          headers: ['Intermediary', 'Envelope', 'Content', 'SPF', 'Original DKIM', 'DMARC'],
          rows: [
            ['Simple forwarder (alias, alumni address)', 'Unchanged MAIL FROM', 'Unchanged', 'Fails (forwarder IP not authorised)', 'Usually passes', 'Passes if aligned DKIM survives'],
            ['Forwarder with SRS', 'Rewritten to forwarder domain', 'Unchanged', 'Passes for forwarder domain (unaligned)', 'Usually passes', 'Passes if aligned DKIM survives'],
            ['Mailing list (adds footer, subject tag)', 'Rewritten to list bounce address', 'Modified', 'Passes for list domain (unaligned)', 'Fails (body or Subject changed)', 'Fails unless From is rewritten'],
            ['Mailing list with From rewriting', 'Rewritten', 'Modified; From becomes the list address', 'Passes for list domain', 'Fails, but list signs as itself', 'Passes for the list domain'],
            ['Security gateway rewriting links or adding banners', 'Unchanged or relayed internally', 'Modified', 'Depends on topology', 'Fails if checked after modification', 'Depends on where checked'],
          ],
        },
        {
          type: 'paragraph',
          text: 'The key observation is that DKIM is the only mechanism that *can* survive an intermediary, and only if the intermediary leaves signed content alone. RFC 9989 builds on this: domains publishing `p=reject` must apply DKIM, and domains whose users post to mailing lists should not publish `p=reject` at all, because their legitimate list traffic will fail. In practice, mailing list software has widely adopted From-header rewriting, for example turning `From: Alex <alex@fabrikam.example>` into `From: "Alex via Security Forum" <forum@lists.example.org>`.',
        },
        {
          type: 'example',
          title: 'A mailing list message as received',
          text: 'The list rewrote the From field so that DMARC is evaluated against its own domain, kept the original author in Reply-To and added a subject tag and footer. The original author’s DKIM signature therefore fails, and the list’s own signature passes.',
          code: [
            'Authentication-Results: mx1.contoso.example;',
            '    spf=pass smtp.mailfrom=forum-bounces@lists.example.org;',
            '    dkim=fail (body hash did not verify) header.d=fabrikam.example header.s=s2026;',
            '    dkim=pass header.d=lists.example.org header.s=list1;',
            '    dmarc=pass header.from=lists.example.org',
            'From: "Alex Morgan via Security Forum" <forum@lists.example.org>',
            'Reply-To: Alex Morgan <alex.morgan@fabrikam.example>',
            'Subject: [sec-forum] Patch notes for December',
            'List-Id: Security Forum <forum.lists.example.org>',
            'List-Unsubscribe: <https://lists.example.org/unsubscribe/forum>',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Fingerprints of indirect flows',
          text: 'Look for `List-Id`, `List-Unsubscribe` and `List-Post` fields (RFC 2919 and RFC 2369), a `Sender:` field naming a list, subject prefixes in brackets, `Delivered-To` or `X-Forwarded-To` style fields, SRS-style envelope addresses beginning `SRS0=`, and a Received hop through a known forwarding service. These explain many authentication failures without any malicious activity.',
        },
      ],
    },
    {
      id: 'arc-overview',
      title: 'What ARC adds',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'ARC addresses a specific problem: when an intermediary modifies a message, the original authentication results become impossible to reproduce downstream. The intermediary saw that the message passed SPF, DKIM and DMARC when it arrived, but the final receiver cannot check that for itself. ARC lets the intermediary **record** what it observed and **seal** that record cryptographically, so that later handlers can verify who made the assertion and that it has not been altered.',
        },
        {
          type: 'paragraph',
          text: 'RFC 8617 frames this in terms of evidence and chain of custody. Each ARC-participating handler that takes custody of a message adds an **ARC Set** of three header fields, all sharing the same instance number `i=`:',
        },
        {
          type: 'table',
          caption: 'The three ARC header fields in each ARC Set',
          headers: ['Field', 'Abbreviation', 'Contents and purpose'],
          rows: [
            ['ARC-Authentication-Results', 'AAR', 'A copy of the Authentication-Results the handler produced on receipt, prefixed with `i=`. This is the handler’s testimony.'],
            ['ARC-Message-Signature', 'AMS', 'A DKIM-like signature over the message headers and body as the handler forwards them, with `i=` in place of DKIM’s `v=`. Lets later handlers detect changes after this hop.'],
            ['ARC-Seal', 'AS', 'A signature over all ARC header fields so far, binding the sets into a chain. Carries `cv=`, the chain validation status this handler found on arrival.'],
          ],
        },
        {
          type: 'example',
          title: 'A two-hop ARC chain (synthetic, values shortened)',
          text: 'A message from Fabrikam passed through a list at lists.example.org (instance 1), then a forwarding service at relay.alumni.example (instance 2), before reaching Contoso.',
          code: [
            'ARC-Seal: i=2; a=rsa-sha256; cv=pass; d=relay.alumni.example; s=arc1; t=1797238500; b=Mx7q...',
            'ARC-Message-Signature: i=2; a=rsa-sha256; c=relaxed/relaxed; d=relay.alumni.example; s=arc1;',
            '    h=from:to:subject:date:message-id; bh=Qk9r...; b=Hn2w...',
            'ARC-Authentication-Results: i=2; relay.alumni.example;',
            '    spf=pass smtp.mailfrom=lists.example.org; dkim=pass header.d=lists.example.org; arc=pass',
            'ARC-Seal: i=1; a=rsa-sha256; cv=none; d=lists.example.org; s=list1; t=1797238438; b=Tp3c...',
            'ARC-Message-Signature: i=1; a=rsa-sha256; c=relaxed/relaxed; d=lists.example.org; s=list1;',
            '    h=from:to:subject:date:message-id:list-id; bh=Ww4e...; b=Lk8s...',
            'ARC-Authentication-Results: i=1; lists.example.org;',
            '    spf=pass smtp.mailfrom=fabrikam.example; dkim=pass header.d=fabrikam.example;',
            '    dmarc=pass header.from=fabrikam.example',
          ].join('\n'),
        },
        {
          type: 'paragraph',
          text: 'Reading from the bottom: when the list (i=1) received the message, Fabrikam’s SPF, DKIM and DMARC all passed. The list then modified the message and sealed it with `cv=none` (no earlier chain existed). The alumni forwarder (i=2) validated the chain, found it intact (`arc=pass`), and sealed again with `cv=pass`. Contoso can now validate the whole chain and learn – *if it trusts lists.example.org* – that the message originally passed DMARC for fabrikam.example.',
        },
      ],
    },
    {
      id: 'arc-validation',
      title: 'Validating an ARC chain',
      level: 'advanced',
      blocks: [
        {
          type: 'diagram',
          title: 'ARC validator actions (RFC 8617 section 5.2)',
          description: 'The steps a receiver follows to compute the chain validation status.',
          steps: [
            { label: 'Collect ARC Sets', detail: 'None → cv=none. More than 50 → fail. Let N be the highest instance number.' },
            { label: 'Check the latest seal', detail: 'If the ARC-Seal with i=N already says cv=fail → fail.' },
            { label: 'Check structure', detail: 'Each set has exactly one AAR, AMS and AS; instances run 1..N with no gaps; i=1 has cv=none and later sets cv=pass. Otherwise → fail.' },
            { label: 'Verify the newest AMS', detail: 'The ARC-Message-Signature with i=N must verify against the message as received. Otherwise → fail.' },
            { label: 'Optionally find oldest-pass', detail: 'Verify older AMS fields to find the earliest instance whose message signature still verifies; this does not affect validity.' },
            { label: 'Verify every ARC-Seal', detail: 'From i=N down to i=1. Any failure → fail.' },
            { label: 'Result', detail: 'cv=pass. Record arc=pass in Authentication-Results; any error, including DNS errors, is treated as permanent failure.' },
          ],
        },
        {
          type: 'paragraph',
          text: 'Two properties of this algorithm matter for analysts. First, only the *newest* message signature has to verify; older AMS fields are expected to break when later handlers modify the message, which is the whole point. Second, all errors are permanent: a DNS failure during validation produces `fail`, not a temporary error, because the chain cannot be retried meaningfully later. RFC 8617 states that a failing chain must be treated the same as no chain at all.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'A valid chain is not a trusted chain',
          text: 'Anyone can run an ARC sealer. An attacker can create a perfectly valid ARC chain whose instance 1 AAR claims `dmarc=pass header.from=northwind-bank.example`. Cryptographic validity proves only that the named sealing domains made the assertions. RFC 8617 leaves it to the receiver’s local policy to decide whose assertions to accept, and receivers that use ARC typically maintain a list of trusted sealers (Microsoft 365, for example, lets administrators configure trusted ARC sealers).',
        },
        {
          type: 'paragraph',
          text: 'RFC 8617 also specifies how DMARC processors may use ARC: as a matter of local policy, a receiver *may* accept the authentication assessments in a valid chain when deciding DMARC disposition, and can indicate this in aggregate reports with a `local_policy` reason. ARC does not change the DMARC result itself; it can change what the receiver decides to do about a failure. RFC 9989 records that, at the time of its publication, no technical method for repairing indirect flows – ARC included – had become widely used.',
        },
      ],
    },
    {
      id: 'arc-triage',
      title: 'Triage: legitimate forwarding or spoofing?',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'When a reported message shows DMARC failure, the analyst’s job is to decide whether the failure is explained by a legitimate mail path. ARC is one piece of evidence; the routing and list fingerprints are others.',
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'From your trusted Authentication-Results, note the DMARC result, each DKIM `header.d` and its result, and any `arc=` result.',
            'Read the Received chain below your border. Identify the hop immediately before your gateway: is it a known list, forwarder, partner gateway or the user’s own forwarding rule?',
            'Look for list and forwarding fingerprints (List-Id, subject tags, SRS addresses, Delivered-To).',
            'If ARC is present, check what your gateway recorded for `arc=`. If it passed, read the AAR with i=1 to see the results observed by the first intermediary, and identify each sealing domain.',
            'Decide whether you trust those sealers. A well-known list host or your own organisation’s forwarding service is different from an unknown domain registered last week.',
            'Compare the content and sender with known-good examples from the same source: unexpected requests for credentials or payments are suspicious regardless of authentication.',
            'Record your conclusion with its basis, for example “DMARC fail explained by modification at list lists.example.org; ARC i=1 AAR (sealed by lists.example.org, chain validated by our gateway) reports DMARC pass for fabrikam.example.”',
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Do not let “it was forwarded” become a blanket excuse',
          text: 'Attackers also send mail through forwarding services and open lists. A legitimate-looking path explains an authentication *failure*; it does not establish that the *content* is legitimate. Continue with URL, attachment and request analysis as you would for any message.',
        },
        {
          type: 'paragraph',
          text: 'Forwarding rules can also be evidence of compromise. An unexpected rule in a user’s mailbox that forwards mail to an external address is a common post-compromise action and should be escalated. When an indirect flow appears in a case, confirm whether it was set up deliberately.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'ARC', definition: 'Authenticated Received Chain (RFC 8617, Experimental): a way for intermediaries to record and seal the authentication results they observed.', glossaryId: 'arc' },
    { term: 'ARC Set', definition: 'The three header fields (AAR, AMS, AS) added by one intermediary, sharing an instance number i=.' },
    { term: 'Chain validation status (cv)', definition: 'The value in ARC-Seal recording whether the chain was none, pass or fail when the sealer received the message.' },
    { term: 'Indirect mail flow', definition: 'Any path in which a message is relayed by an intermediary (forwarder, alias, list) rather than delivered directly from author to recipient.' },
    { term: 'Sender Rewriting Scheme (SRS)', definition: 'A forwarder practice of rewriting the envelope sender to its own domain so that SPF passes at the next hop.' },
    { term: 'Mediator', definition: 'An intermediary, such as a mailing list, that reposts messages and may modify them (RFC 5598).' },
    { term: 'Alignment', definition: 'DMARC’s requirement that a passing SPF or DKIM domain matches the From domain.', glossaryId: 'alignment' },
    { term: 'Authentication-Results', definition: 'The field in which each receiver records its results; ARC copies it into ARC-Authentication-Results.', glossaryId: 'authentication-results' },
  ],
  misconceptions: [
    {
      misconception: 'A valid ARC chain proves the message is authentic.',
      correction: 'It proves only that the sealing domains made their assertions and that the chain is intact. Whether to believe them depends on trusting those sealers.',
    },
    {
      misconception: 'ARC changes a DMARC fail into a DMARC pass.',
      correction: 'The DMARC result stays fail. A receiver may, by local policy, choose not to apply the domain owner’s policy because trusted ARC evidence explains the failure.',
    },
    {
      misconception: 'ARC is a widely deployed Internet Standard.',
      correction: 'RFC 8617 is an Experimental RFC. Some large providers use it, but RFC 9989 notes that no indirect-flow repair method had become widely used at its publication.',
    },
    {
      misconception: 'All DMARC failures on forwarded mail can be safely ignored.',
      correction: 'Attackers can use forwarders and lists too. Authentication failures explained by the path still require normal content and URL analysis, and unexpected forwarding rules may indicate compromise.',
    },
  ],
  exercise: {
    title: 'Forwarded or forged?',
    scenario: 'A Contoso employee forwards all mail from a personal mailbox at `mail.example.net` to their work address. They report a message apparently from `Fabrikam Billing <billing@fabrikam.example>`. Contoso’s gateway recorded `spf=fail smtp.mailfrom=fabrikam.example; dkim=pass header.d=fabrikam.example; dmarc=pass header.from=fabrikam.example; arc=pass`. The hop before Contoso is `mx-out.mail.example.net`. A second message the same day, also apparently from Fabrikam Billing, shows `spf=pass smtp.mailfrom=invoices-fab.example; dkim=none; dmarc=fail header.from=fabrikam.example; arc=pass`, with an ARC chain of one set sealed by `d=invoices-fab.example` whose AAR claims `dmarc=pass header.from=fabrikam.example`.',
    tasks: [
      'Explain the SPF failure on the first message.',
      'Is the first message’s authentication picture consistent with legitimate forwarding?',
      'What does the ARC chain on the second message prove?',
      'What would you do with each message?',
    ],
    solution: [
      'The final hop came from the personal provider’s forwarding server, which Fabrikam’s SPF record does not authorise. The envelope sender was not rewritten.',
      'Yes. The aligned Fabrikam DKIM signature survived forwarding and DMARC passed on DKIM. The path through a known provider explains SPF. Content analysis is still required.',
      'Only that `invoices-fab.example` sealed an assertion. That domain is unrelated to Fabrikam and is not a trusted sealer, so its claim that DMARC passed for fabrikam.example has no weight. Contoso’s own DMARC result – fail – stands.',
      'First message: proceed with normal content review; likely benign if the content matches expected Fabrikam billing. Second message: treat as a spoofing attempt (T1566), search for other recipients, consider blocking `invoices-fab.example`, and review whether the domain was registered for the campaign (T1583.001).',
    ],
    analyserLink: {
      label: 'Analyse forwarded mail',
      description: 'Review a related signed newsletter whose SPF failed after forwarding; its sender differs from the exercise scenario.',
      section: 'routing',
      sampleId: 'forwarded-spf',
    },
  },
  quiz: [
    {
      id: 'soc-ch13-q1',
      question: 'Which authentication mechanism usually survives a simple forwarder that does not change content?',
      options: [
        { id: 'a', text: 'SPF for the original envelope domain', correct: false, explanation: 'The forwarder’s IP is not authorised by the original domain, so SPF usually fails.' },
        { id: 'b', text: 'The original author’s DKIM signature', correct: true, explanation: 'Correct. With content unchanged, the signature still verifies.' },
        { id: 'c', text: 'Neither', correct: false, explanation: 'DKIM normally survives unchanged forwarding.' },
        { id: 'd', text: 'Both, always', correct: false, explanation: 'SPF does not survive unless the envelope is rewritten, and then it passes only for the forwarder’s domain.' },
      ],
    },
    {
      id: 'soc-ch13-q2',
      question: 'Which three header fields make up an ARC Set?',
      options: [
        { id: 'a', text: 'ARC-Authentication-Results, ARC-Message-Signature, ARC-Seal', correct: true, explanation: 'Correct. AAR, AMS and AS share an instance number.' },
        { id: 'b', text: 'Authentication-Results, DKIM-Signature, Received', correct: false, explanation: 'These are ordinary header fields, not ARC fields.' },
        { id: 'c', text: 'ARC-Seal, ARC-Received, ARC-Policy', correct: false, explanation: 'ARC-Received and ARC-Policy do not exist.' },
        { id: 'd', text: 'Received-SPF, ARC-Seal, List-Id', correct: false, explanation: 'Only ARC-Seal belongs to an ARC Set.' },
      ],
    },
    {
      id: 'soc-ch13-q3',
      question: 'What value of `cv=` must appear in the ARC-Seal with `i=1`?',
      options: [
        { id: 'a', text: 'pass', correct: false, explanation: 'There is no earlier chain to pass at instance 1.' },
        { id: 'b', text: 'none', correct: true, explanation: 'Correct. The first sealer found no chain, so cv=none.' },
        { id: 'c', text: 'fail', correct: false, explanation: 'A fail at any instance invalidates the chain.' },
        { id: 'd', text: 'neutral', correct: false, explanation: 'neutral is not a defined cv value.' },
      ],
    },
    {
      id: 'soc-ch13-q4',
      question: 'An unknown domain registered yesterday has sealed a valid ARC chain whose AAR claims DMARC passed for your bank’s domain. What weight should that claim carry?',
      options: [
        { id: 'a', text: 'Full weight, because the chain is cryptographically valid', correct: false, explanation: 'Validity proves who sealed, not that the sealer is honest.' },
        { id: 'b', text: 'None, unless the sealer is on your list of trusted sealers', correct: true, explanation: 'Correct. ARC evidence is testimony; it is only as good as your trust in the witness.' },
        { id: 'c', text: 'It overrides your gateway’s DMARC fail', correct: false, explanation: 'Your own result stands; ARC can only inform local policy.' },
        { id: 'd', text: 'It proves the message was forwarded by the bank', correct: false, explanation: 'It proves nothing about the bank.' },
      ],
    },
    {
      id: 'soc-ch13-q5',
      question: 'Why does a typical mailing list break the author’s DKIM signature?',
      options: [
        { id: 'a', text: 'Lists remove all DKIM-Signature fields by design', correct: false, explanation: 'Lists generally leave signatures in place; the problem is modified content.' },
        { id: 'b', text: 'Lists add footers or subject tags, changing signed content', correct: true, explanation: 'Correct. Body or Subject changes cause the hash or signature check to fail.' },
        { id: 'c', text: 'Lists send from a different IP address', correct: false, explanation: 'The IP affects SPF, not DKIM.' },
        { id: 'd', text: 'Lists re-encrypt the message', correct: false, explanation: 'Lists do not encrypt messages, and DKIM is not affected by transport encryption.' },
      ],
    },
    {
      id: 'soc-ch13-q6',
      question: 'Under RFC 8617, how should a receiver treat a message whose ARC chain validation status is `fail`?',
      options: [
        { id: 'a', text: 'Reject it immediately', correct: false, explanation: 'RFC 8617 does not require rejection.' },
        { id: 'b', text: 'The same as a message with no ARC chain', correct: true, explanation: 'Correct. A failed chain carries no ARC information.' },
        { id: 'c', text: 'Retry validation later because the error may be temporary', correct: false, explanation: 'RFC 8617 treats all ARC validation errors as permanent.' },
        { id: 'd', text: 'As DMARC pass', correct: false, explanation: 'A failing chain cannot support any positive conclusion.' },
      ],
    },
    {
      id: 'soc-ch13-q7',
      question: 'What is the standards status of ARC?',
      options: [
        { id: 'a', text: 'Internet Standard', correct: false, explanation: 'RFC 8617 has not reached that maturity level.' },
        { id: 'b', text: 'Experimental RFC', correct: true, explanation: 'Correct. RFC 8617 was published in the Experimental category.' },
        { id: 'c', text: 'Historic', correct: false, explanation: 'It has not been reclassified as Historic.' },
        { id: 'd', text: 'Part of RFC 9989', correct: false, explanation: 'RFC 9989 mentions ARC but does not incorporate it.' },
      ],
    },
  ],
  summaryPoints: [
    'Forwarders, aliases and mailing lists routinely break SPF and often DKIM, causing legitimate DMARC failures.',
    'DKIM survives forwarding when content is unchanged; lists commonly rewrite From to restore DMARC alignment for their own domain.',
    'ARC (RFC 8617, Experimental) lets intermediaries seal the results they observed: AAR, AMS and AS per instance.',
    'Validation checks structure, the newest AMS and every seal; any error is a permanent fail, equivalent to no chain.',
    'A valid chain proves who sealed it, not that they are honest; receivers rely on ARC only for trusted sealers.',
    'Path evidence explains authentication failures but not content; continue normal phishing analysis.',
  ],
  references: [
    { title: 'RFC 8617 – The Authenticated Received Chain (ARC) Protocol', url: 'https://www.rfc-editor.org/rfc/rfc8617.html', publisher: 'RFC Editor', note: 'Experimental specification of ARC Sets, sealing and validation.' },
    { title: 'RFC 7960 – Interoperability Issues between DMARC and Indirect Email Flows', url: 'https://www.rfc-editor.org/rfc/rfc7960.html', publisher: 'RFC Editor' },
    { title: 'RFC 9989 – Domain-Based Message Authentication, Reporting, and Conformance (DMARC)', url: 'https://www.rfc-editor.org/rfc/rfc9989.html', publisher: 'RFC Editor', note: 'Section 7.4 on interoperability with indirect flows.' },
    { title: 'Configure trusted ARC sealers', url: 'https://learn.microsoft.com/en-us/defender-office-365/email-authentication-arc-configure', publisher: 'Microsoft Learn' },
    { title: 'Best practices for forwarding email to Gmail', url: 'https://support.google.com/a/answer/175365', publisher: 'Google Workspace Admin Help' },
  ],
  analyserLinks: [
    { label: 'Forwarded message', description: 'See SPF fail after forwarding while DKIM survives.', section: 'authentication', sampleId: 'forwarded-spf' },
    { label: 'Mailing list message', description: 'Inspect list headers, From rewriting and the resulting authentication.', section: 'headers', sampleId: 'mailing-list' },
    { label: 'Multi-hop routing', description: 'Trace intermediaries through the Received chain.', section: 'routing', sampleId: 'multi-hop-routing' },
  ],
}

export default chapter
