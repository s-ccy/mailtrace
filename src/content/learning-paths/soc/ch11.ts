import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch11',
  pathId: 'soc',
  number: 11,
  title: 'DMARC Fundamentals and Alignment',
  summary: 'Understand how DMARC (RFC 9989) links SPF and DKIM to the visible From domain through identifier alignment, how policy is discovered with the DNS Tree Walk, and how to interpret DMARC results and policies during investigations.',
  audience: 'SOC analysts, email security engineers and incident responders who assess whether a message legitimately uses its From domain.',
  difficulty: 'advanced',
  estimatedMinutes: 40,
  introduction: [
    'Chapters 9 and 10 ended with the same caveat: neither SPF nor DKIM says anything about the `From:` address that the recipient actually sees. An attacker can pass SPF for their own envelope domain and sign with their own DKIM key while showing `From: Northwind Bank <security@northwind-bank.example>`. DMARC – Domain-based Message Authentication, Reporting, and Conformance – closes that gap.',
    'DMARC lets the owner of a domain publish a policy in DNS that says, in effect: “mail using my domain in the From field should be validated by SPF or DKIM *for a domain that aligns with mine*; here is how I would like you to treat mail that fails; and here is where to send reports.” A receiver that participates in DMARC checks alignment, decides pass or fail, and may take the domain owner’s preference into account.',
    'The current core specification is **RFC 9989** (May 2026), which obsoletes RFC 7489 and RFC 9091. It changes how the Organizational Domain is found (the DNS Tree Walk replaces dependence on a Public Suffix List), removes the `pct` tag in favour of a `t=` testing flag, and adds `np=` and `psd=`. Reporting is now specified separately in RFC 9990 (aggregate) and RFC 9991 (failure). If you learnt DMARC from RFC 7489, this chapter highlights what has changed.',
  ],
  objectives: [
    'Explain the problem DMARC solves and why alignment is the core concept.',
    'Determine whether an SPF- or DKIM-authenticated domain is in strict or relaxed alignment with a From domain.',
    'Describe policy discovery and the DNS Tree Walk defined in RFC 9989, including the role of `psd=`.',
    'Read a DMARC policy record and explain the `p`, `sp`, `np`, `adkim`, `aspf`, `t`, `rua`, `ruf` and `fo` tags.',
    'Interpret `dmarc=pass` and `dmarc=fail` results and the receiver’s applied policy correctly.',
    'Recognise the limits of DMARC, including display-name abuse, lookalike domains and indirect mail flows.',
  ],
  prerequisites: [
    'Path C chapters 9 (SPF) and 10 (DKIM).',
    'Path C chapter 4 (header fields), particularly the `From:` field.',
    'DNS basics: TXT records, subdomains and NXDOMAIN responses.',
  ],
  sections: [
    {
      id: 'why-dmarc',
      title: 'The problem DMARC solves',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'DMARC connects email authentication to the domain in the visible From address. It asks whether a passing SPF or DKIM check belongs to a domain that matches according to the policy. A domain can also publish its preferred treatment of failures. A pass is not proof that the content is safe; a failure is not always proof of fraud.',
        },
        {
          type: 'paragraph',
          text: 'RFC 9989 calls the domain in the `From:` header the **Author Domain**. It is the one identity that every recipient sees and that most users rely on. SPF authenticates the envelope domain and DKIM authenticates the signing domain; both can be completely unrelated to the Author Domain. DMARC adds a single, decisive rule: a message only passes DMARC if at least one of those *authenticated* domains is **aligned** with the Author Domain.',
        },
        {
          type: 'paragraph',
          text: 'The consequence is that a domain owner can make exact-domain spoofing detectable. If Northwind Bank publishes a DMARC policy, a message showing `From: alerts@northwind-bank.example` that was neither sent through Northwind’s authorised servers (aligned SPF) nor signed by Northwind’s key (aligned DKIM) will fail DMARC at participating receivers.',
        },
        {
          type: 'callout',
          tone: 'standard',
          title: 'What a DMARC pass means – in the standard’s own framing',
          text: 'RFC 9989 section 1 stresses that a DMARC pass only indicates that use of the Author Domain was validated as authorised by the Domain Owner. It carries no assertion about the value or safety of the message. A compromised mailbox at a genuine domain, or an attacker using their own properly configured domain, will pass DMARC.',
        },
        {
          type: 'table',
          caption: 'How the three mechanisms fit together',
          headers: ['Mechanism', 'Authenticated identity', 'Linked to From by'],
          rows: [
            ['SPF', 'MAIL FROM domain (DMARC ignores the HELO identity)', 'DMARC SPF alignment (`aspf`)'],
            ['DKIM', 'Signing domain (`d=`)', 'DMARC DKIM alignment (`adkim`)'],
            ['DMARC', 'Author Domain (From)', 'Pass if either SPF or DKIM is both passing and aligned'],
          ],
        },
      ],
    },
    {
      id: 'alignment',
      title: 'Identifier alignment',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'DMARC defines two alignment modes, chosen by the domain owner separately for SPF (`aspf`) and DKIM (`adkim`). In **strict** mode the authenticated domain must be identical to the Author Domain (comparison is case-insensitive). In **relaxed** mode, the default, the two must share the same **Organizational Domain**. RFC 9989 notes that nearly all domain owners find relaxed alignment sufficient.',
        },
        {
          type: 'table',
          caption: 'Alignment examples (Author Domain news.fabrikam.example, Organizational Domain fabrikam.example)',
          headers: ['Authenticated identifier', 'Relaxed', 'Strict'],
          rows: [
            ['DKIM `d=news.fabrikam.example`', 'Aligned', 'Aligned'],
            ['DKIM `d=fabrikam.example`', 'Aligned', 'Not aligned'],
            ['SPF `mail.fabrikam.example`', 'Aligned', 'Not aligned'],
            ['DKIM `d=mailer.example` (an email service provider)', 'Not aligned', 'Not aligned'],
            ['SPF `fabrikam-mail.example`', 'Not aligned', 'Not aligned'],
          ],
        },
        {
          type: 'paragraph',
          text: 'Two details are easy to miss. First, only a *passing* result counts: an SPF fail for an aligned domain contributes nothing. Second, any one aligned pass is enough – a message with SPF failing because of forwarding but an aligned DKIM pass still passes DMARC. This is why domain owners are strongly advised to sign with DKIM: RFC 9989 states that domains publishing `p=reject` must not rely solely on SPF and must apply valid DKIM signatures.',
        },
        {
          type: 'diagram',
          title: 'DMARC evaluation at a receiver',
          description: 'The order of operations defined in RFC 9989 section 5.3, from extracting the Author Domain to applying policy.',
          steps: [
            { label: 'Extract the Author Domain', detail: 'Take the domain from the From header. Zero or several domains → DMARC validation is normally not possible. IDN U-labels are converted to A-labels.' },
            { label: 'Discover the policy', detail: 'Query _dmarc.<Author Domain>; if absent, perform the DNS Tree Walk. No record → DMARC does not apply.' },
            { label: 'Collect authenticated identifiers', detail: 'SPF result and MAIL FROM domain; each DKIM result with its d= and s= values.' },
            { label: 'Check alignment', detail: 'Compare each passing identifier with the Author Domain under the strict or relaxed mode from aspf/adkim.' },
            { label: 'Decide pass or fail', detail: 'Pass if at least one passing identifier aligns; otherwise fail. DNS errors → no pass/fail conclusion.' },
            { label: 'Apply local policy', detail: 'The receiver decides disposition, taking the Domain Owner Assessment Policy (p, sp or np, adjusted by t) into account.' },
            { label: 'Record and report', detail: 'Add dmarc= to Authentication-Results; store data for aggregate reports if the domain requested them.' },
          ],
        },
      ],
    },
    {
      id: 'policy-record',
      title: 'The DMARC policy record',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'A DMARC Policy Record is a DNS `TXT` record at the name `_dmarc.` followed by the domain. It uses the same tag-list syntax as DKIM. The `v=DMARC1` tag must come first; a record without it, or with it elsewhere, is ignored. If more than one DMARC record is returned for a name, all are discarded.',
        },
        {
          type: 'example',
          title: 'A synthetic DMARC record',
          text: 'Northwind Bank publishes the record below. It requests rejection of failing mail from the domain and its existing subdomains, rejection for non-existent subdomains, relaxed alignment for both mechanisms, and daily aggregate reports.',
          code: [
            '_dmarc.northwind-bank.example. TXT',
            '    "v=DMARC1; p=reject; sp=reject; np=reject; adkim=r; aspf=r;',
            '     rua=mailto:dmarc-reports@northwind-bank.example"',
            '',
            'Receiver result for a spoof:',
            'Authentication-Results: mx1.contoso.example;',
            '    spf=pass smtp.mailfrom=bulk.attacker-infra.example;',
            '    dkim=none;',
            '    dmarc=fail (p=reject dis=quarantine) header.from=northwind-bank.example',
          ].join('\n'),
        },
        {
          type: 'table',
          caption: 'DMARC tags defined by RFC 9989 section 4.7',
          headers: ['Tag', 'Purpose', 'Notes'],
          rows: [
            ['`v`', 'Version; must be `DMARC1` and first.', 'Required.'],
            ['`p`', 'Domain Owner Assessment Policy: `none`, `quarantine` or `reject`.', 'If missing from an otherwise valid record, treated as `p=none`.'],
            ['`sp`', 'Policy for existing subdomains of the Organizational Domain.', 'Falls back to `p`.'],
            ['`np`', 'Policy for non-existent subdomains (NXDOMAIN).', 'New in the core spec (from RFC 9091). Falls back to `sp`, then `p`.'],
            ['`adkim` / `aspf`', 'Alignment mode: `r` (relaxed, default) or `s` (strict).', 'Set independently.'],
            ['`t`', 'Test mode: `y` or `n` (default).', 'Replaces part of the old `pct` function; see below.'],
            ['`psd`', 'Public Suffix Domain flag: `y`, `n` or `u` (default).', 'Used during the Tree Walk to identify Organizational Domains.'],
            ['`rua`', 'Where to send aggregate reports (RFC 9990).', 'Without it, receivers must not send aggregate reports.'],
            ['`ruf`', 'Where to send failure reports (RFC 9991).', 'Many receivers send none, for privacy reasons.'],
            ['`fo`', 'Failure reporting options (`0`, `1`, `d`, `s`).', 'Ignored without `ruf`.'],
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Changes from RFC 7489 (historical)',
          text: 'RFC 7489 defined a `pct` tag for applying the policy to a percentage of failing mail, plus `rf` and `ri` tags for report format and interval. RFC 9989 removes all three. Operational experience showed that percentages other than 0 and 100 were rarely useful, so the `t=y` flag now signals that the owner is testing: a receiver is asked to apply the policy one level below the published value (`reject` is treated as `quarantine`, `quarantine` as `none`). You will still meet old records containing these tags; receivers following RFC 9989 ignore unknown and removed tags.',
        },
        {
          type: 'paragraph',
          text: 'In the example above, the receiver recorded `p=reject dis=quarantine`. The published policy was reject, but the receiver chose to quarantine. That is entirely within its rights: RFC 9989 says failing mail is handled according to the receiver’s local policies, which *may* take the domain owner’s preference into account, and states that receivers must not reject solely because of `p=reject` without other knowledge and analysis. The comment syntax shown (`p=` and `dis=`) is a common vendor convention rather than a standardised field, so always check what your own gateway writes.',
        },
      ],
    },
    {
      id: 'tree-walk',
      title: 'Organizational Domains and the DNS Tree Walk',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'Relaxed alignment and policy inheritance both depend on knowing a domain’s **Organizational Domain** – the highest domain in its hierarchy that is under the same administrative authority. RFC 7489 relied on a Public Suffix List (PSL) to work this out, but did not say which list or how often to refresh it, so different receivers could reach different answers. RFC 9989 replaces this with a discovery procedure based on DMARC records themselves, known as the **DNS Tree Walk**.',
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'Query `_dmarc.` at the starting domain. Discard records that do not begin with `v=DMARC1`; if several remain, discard them all.',
            'If a single record remains and it contains `psd=n` or `psd=y`, stop.',
            'Otherwise remove the left-most label and query again. To limit load, a name with eight or more labels is first shortened to seven, so a walk never needs more than eight queries.',
            'Repeat until a stopping record is found or no labels remain.',
          ],
        },
        {
          type: 'paragraph',
          text: 'To choose the Organizational Domain from the records found (longest name first): a record with `psd=n` marks its own domain as the Organizational Domain; a record with `psd=y` (other than at the starting point) marks a Public Suffix Domain, so the Organizational Domain is the name one label below it; otherwise the record found at the name with the fewest labels wins. If nothing decides, the starting domain is its own Organizational Domain.',
        },
        {
          type: 'example',
          title: 'Tree Walk for an Author Domain with no record of its own',
          text: 'A message arrives from `alerts@cards.uk.northwind-bank.example`. No record exists at the Author Domain, so policy discovery walks up the tree.',
          code: [
            '_dmarc.cards.uk.northwind-bank.example   -> no record',
            '_dmarc.uk.northwind-bank.example         -> no record',
            '_dmarc.northwind-bank.example            -> "v=DMARC1; p=reject; sp=quarantine"',
            '_dmarc.example                           -> no record',
            '',
            'Organizational Domain: northwind-bank.example (fewest labels with a record)',
            'Policy applied: sp=quarantine, because the Author Domain is an existing subdomain',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'simplification',
          title: 'Simplified model',
          text: 'The example ignores the separate rule for choosing a starting point when the Author Domain has more than eight labels, and the differences between policy discovery (section 4.10.1) and alignment evaluation (section 4.10.2). For most real domains the result matches what a PSL-based approach gave, but where an organisation publishes `psd=n` on a subdomain, or a suffix operator publishes `psd=y`, the outcomes can differ.',
        },
        {
          type: 'subheading',
          text: 'Non-existent subdomains and np=',
        },
        {
          type: 'paragraph',
          text: 'Attackers sometimes use invented subdomains such as `secure-login.northwind-bank.example` that do not exist in DNS. Before `np` existed, such names inherited `sp` or `p`. The `np` tag lets an owner request strict handling for names that return NXDOMAIN without affecting real subdomains still being brought into compliance. For an analyst, an Author Domain that does not exist is itself a strong indicator of abuse.',
        },
      ],
    },
    {
      id: 'investigating-dmarc',
      title: 'Using DMARC in investigations',
      level: 'core',
      blocks: [
        {
          type: 'list',
          ordered: true,
          items: [
            'Use only the `dmarc=` result added by your own trusted gateway. Record its authentication service identifier and position in the header block.',
            'Note `header.from` – the Author Domain evaluated – and confirm it matches what the user saw. Multiple From addresses or a malformed From prevent normal DMARC evaluation and are suspicious in themselves.',
            'Determine *why* it passed or failed: which identifier aligned, or which were unaligned or failing.',
            'Note the published policy and the receiver’s actual disposition. A `p=none` domain receives no protection from DMARC enforcement, so its absence of quarantine is not evidence of legitimacy.',
            'For a pass, remember the limits: lookalike domains, display-name tricks and compromised accounts all pass DMARC for the domain actually used.',
            'For a fail, check indirect flows: mailing lists and forwarders that modify messages are the most common causes of legitimate failures (chapter 13).',
          ],
        },
        {
          type: 'table',
          caption: 'Common DMARC outcomes and their usual interpretation',
          headers: ['Pattern', 'Likely meaning', 'Next step'],
          rows: [
            ['dmarc=pass via aligned DKIM, unknown sender', 'Domain genuinely used; possibly a compromised account or a malicious but authentic domain.', 'Check domain age and reputation, account activity, content and URLs.'],
            ['dmarc=fail, spf=pass for unrelated domain, dkim=none', 'Classic exact-domain spoofing attempt.', 'Treat as high suspicion; search for other recipients; consider blocking.'],
            ['dmarc=fail, dkim=fail for From domain, list hop present', 'Mailing list modified the message.', 'Check for ARC and list headers before escalating.'],
            ['dmarc=none', 'No DMARC record found for the Author Domain or its Organizational Domain.', 'DMARC provides no evidence either way.'],
            ['dmarc=temperror / permerror', 'DNS failure or unusable record.', 'No conclusion; rely on other evidence.'],
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'DMARC does not stop lookalikes',
          text: 'DMARC protects the exact domain that publishes the policy (and its subdomains). It does nothing to stop `northwind-bank-secure.example` or `nórthwind-bank.example`, which are different domains whose owners can publish their own passing records. Chapter 14 covers impersonation that DMARC cannot address.',
        },
        {
          type: 'paragraph',
          text: 'Aggregate reports (RFC 9990) are XML summaries that receivers send to the `rua` address, typically daily, listing source IPs, volumes and authentication outcomes for the domain. For a SOC that defends its *own* domains, these reports are a valuable source of intelligence about spoofing campaigns and unauthorised senders. Failure reports (RFC 9991) are per-message but are often heavily redacted or not sent at all, for privacy reasons.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'DMARC', definition: 'Domain-based Message Authentication, Reporting, and Conformance (RFC 9989): a policy and alignment layer that ties SPF and DKIM results to the From domain.', glossaryId: 'dmarc' },
    { term: 'Author Domain', definition: 'The domain in the From header field; the identity DMARC protects.', glossaryId: 'header-from' },
    { term: 'Identifier alignment', definition: 'The requirement that a passing SPF or DKIM domain is identical to (strict) or shares an Organizational Domain with (relaxed) the Author Domain.', glossaryId: 'alignment' },
    { term: 'Organizational Domain', definition: 'The highest domain in a name’s hierarchy under the same administrative authority; determined in RFC 9989 by the DNS Tree Walk.', glossaryId: 'organizational-domain' },
    { term: 'DNS Tree Walk', definition: 'The RFC 9989 procedure of querying _dmarc records at successively shorter names to discover policy and Organizational Domains, limited to eight queries.' },
    { term: 'Domain Owner Assessment Policy', definition: 'The handling preference (none, quarantine, reject) a domain owner publishes in p, sp or np.' },
    { term: 'Public Suffix Domain (PSD)', definition: 'A domain under which unrelated parties register names; flagged in DMARC with psd=y.' },
    { term: 'Aggregate report', definition: 'An XML summary of authentication results sent to the rua address (RFC 9990).' },
    { term: 'TXT record', definition: 'The DNS record type used to publish DMARC policies at _dmarc names.', glossaryId: 'txt-record' },
  ],
  misconceptions: [
    {
      misconception: 'DMARC pass means the email is safe.',
      correction: 'DMARC pass only shows the From domain was used with the domain owner’s authorisation. Compromised accounts and attacker-owned domains pass DMARC.',
    },
    {
      misconception: 'DMARC requires both SPF and DKIM to pass.',
      correction: 'One aligned pass from either mechanism is enough. Many legitimate forwarded messages pass on DKIM alone.',
    },
    {
      misconception: 'If a domain publishes p=reject, receivers must reject failing mail.',
      correction: 'The policy is a request. RFC 9989 leaves disposition to receivers’ local policy and says they must not reject solely because of p=reject; quarantine is a common choice.',
    },
    {
      misconception: 'The pct tag lets a domain enforce on a percentage of mail.',
      correction: 'That was RFC 7489. RFC 9989 removed pct; the t=y flag now signals testing and asks receivers to apply the policy one level lower.',
    },
    {
      misconception: 'DMARC prevents lookalike domains such as northwind-bank-secure.example.',
      correction: 'DMARC protects only the domain that publishes the record. Lookalike domains are separate domains with their own (possibly passing) authentication.',
    },
  ],
  exercise: {
    title: 'Explaining a DMARC verdict',
    scenario: 'Three messages reached Contoso on the same morning. Contoso’s gateway recorded: (A) `spf=pass smtp.mailfrom=bounce.news.fabrikam.example; dkim=pass header.d=esp-mail.example; dmarc=pass header.from=fabrikam.example`. (B) `spf=fail smtp.mailfrom=fabrikam.example; dkim=pass header.d=fabrikam.example; dmarc=pass header.from=fabrikam.example`. (C) `spf=pass smtp.mailfrom=esp-mail.example; dkim=pass header.d=esp-mail.example; dmarc=fail header.from=fabrikam.example`. Fabrikam publishes `v=DMARC1; p=quarantine; adkim=r; aspf=r`.',
    tasks: [
      'For each message, identify which identifier (if any) produced the DMARC result.',
      'Which message is most consistent with forwarding?',
      'Message C passed both SPF and DKIM. Explain why DMARC failed.',
      'Would changing `aspf=r` to `aspf=s` change the outcome for message A?',
    ],
    solution: [
      'A: SPF – `bounce.news.fabrikam.example` shares the Organizational Domain `fabrikam.example`, so relaxed SPF alignment passes; the DKIM signature is unaligned. B: DKIM – `d=fabrikam.example` aligns. C: none – both passing identifiers belong to `esp-mail.example`.',
      'Message B: SPF failed for the aligned envelope domain (consistent with a forwarder’s IP) while the aligned DKIM signature survived.',
      'Neither passing identifier is aligned with `fabrikam.example`. DMARC needs a passing *and* aligned identifier. This could be a misconfigured legitimate service that has not been set up to sign as Fabrikam, or abuse of the ESP by someone else; investigate content and sending account.',
      'Yes. Under strict SPF alignment `bounce.news.fabrikam.example` must be identical to `fabrikam.example`, which it is not, and the DKIM signature is unaligned, so DMARC would fail.',
    ],
    analyserLink: {
      label: 'Analyse a spoofed bank email',
      description: 'See DMARC alignment fail for an exact-domain spoof and how the analyser explains it.',
      section: 'authentication',
      sampleId: 'spoofed-bank',
    },
  },
  quiz: [
    {
      id: 'soc-ch11-q1',
      question: 'Which document is the current core DMARC specification?',
      options: [
        { id: 'a', text: 'RFC 7489', correct: false, explanation: 'RFC 7489 is the historical specification; it has been obsoleted by RFC 9989.' },
        { id: 'b', text: 'RFC 9989', correct: true, explanation: 'Correct. RFC 9989 (May 2026) is the Standards Track core specification and obsoletes RFC 7489 and RFC 9091.' },
        { id: 'c', text: 'RFC 9990', correct: false, explanation: 'RFC 9990 covers aggregate reporting, not the core protocol.' },
        { id: 'd', text: 'RFC 7208', correct: false, explanation: 'RFC 7208 is SPF.' },
      ],
    },
    {
      id: 'soc-ch11-q2',
      question: 'From domain `fabrikam.example`, DKIM pass with `d=mail.fabrikam.example`, SPF fail. With default alignment settings, what is the DMARC result?',
      options: [
        { id: 'a', text: 'pass', correct: true, explanation: 'Correct. Relaxed DKIM alignment is the default and both domains share the Organizational Domain fabrikam.example.' },
        { id: 'b', text: 'fail, because SPF failed', correct: false, explanation: 'DMARC needs only one aligned pass; the SPF failure does not matter.' },
        { id: 'c', text: 'fail, because the domains are not identical', correct: false, explanation: 'Identical domains are required only under strict alignment (adkim=s).' },
        { id: 'd', text: 'none', correct: false, explanation: 'None would indicate no DMARC record was found.' },
      ],
    },
    {
      id: 'soc-ch11-q3',
      question: 'What does the RFC 9989 tag `np=reject` express?',
      options: [
        { id: 'a', text: 'Reject mail that has no DKIM signature', correct: false, explanation: 'np concerns domain existence, not signatures.' },
        { id: 'b', text: 'The owner’s preference for mail using non-existent subdomains that fails DMARC', correct: true, explanation: 'Correct. np applies to subdomains that return NXDOMAIN.' },
        { id: 'c', text: 'Reject mail when no policy is published', correct: false, explanation: 'If no policy is found, DMARC does not apply at all.' },
        { id: 'd', text: 'Never send reports', correct: false, explanation: 'Reporting is controlled by rua and ruf.' },
      ],
    },
    {
      id: 'soc-ch11-q4',
      question: 'A domain publishes `p=reject; t=y`. How does RFC 9989 ask receivers to treat failing mail?',
      options: [
        { id: 'a', text: 'Reject it', correct: false, explanation: 'With t=y the owner is testing and asks for the policy one level below reject.' },
        { id: 'b', text: 'Quarantine it', correct: true, explanation: 'Correct. t=y with p=reject signals an expectation of quarantine handling.' },
        { id: 'c', text: 'Apply the policy to 50% of messages', correct: false, explanation: 'Percentage sampling was the removed pct tag; t is a yes/no flag.' },
        { id: 'd', text: 'Ignore DMARC entirely', correct: false, explanation: 't does not switch off evaluation or reporting.' },
      ],
    },
    {
      id: 'soc-ch11-q5',
      question: 'How does RFC 9989 determine an Organizational Domain?',
      options: [
        { id: 'a', text: 'By consulting a mandated Public Suffix List', correct: false, explanation: 'That was the RFC 7489 approach, now replaced.' },
        { id: 'b', text: 'By a DNS Tree Walk over _dmarc records, using psd= flags and the shortest name with a record', correct: true, explanation: 'Correct. The DNS Tree Walk discovers Organizational Domains from published DMARC records.' },
        { id: 'c', text: 'By taking the last two labels of the domain', correct: false, explanation: 'This fails for many suffixes and was never the standard.' },
        { id: 'd', text: 'By WHOIS registration data', correct: false, explanation: 'DMARC does not use registration data.' },
      ],
    },
    {
      id: 'soc-ch11-q6',
      question: 'A phishing email from `security@northwind-bank-support.example` passes DMARC. What is the correct interpretation?',
      options: [
        { id: 'a', text: 'It is genuine Northwind Bank mail', correct: false, explanation: 'The pass is for northwind-bank-support.example, a different domain.' },
        { id: 'b', text: 'The owner of northwind-bank-support.example authorised use of that domain; the domain itself may be a lookalike', correct: true, explanation: 'Correct. DMARC validates the domain used, not resemblance to another brand.' },
        { id: 'c', text: 'The gateway must be misconfigured', correct: false, explanation: 'Lookalike domains passing DMARC is expected behaviour.' },
        { id: 'd', text: 'Northwind Bank’s p=reject policy failed', correct: false, explanation: 'Northwind’s policy only applies to its own domain and subdomains.' },
      ],
    },
    {
      id: 'soc-ch11-q7',
      question: 'Which identity does DMARC use from SPF?',
      options: [
        { id: 'a', text: 'Both the HELO and MAIL FROM identities', correct: false, explanation: 'RFC 9989 states DMARC relies solely on SPF validation of the MAIL FROM identity.' },
        { id: 'b', text: 'Only the MAIL FROM identity', correct: true, explanation: 'Correct. HELO results do not contribute to DMARC.' },
        { id: 'c', text: 'Only the HELO identity', correct: false, explanation: 'HELO is not used by DMARC.' },
        { id: 'd', text: 'The Reply-To domain', correct: false, explanation: 'Reply-To is never authenticated.' },
      ],
    },
  ],
  summaryPoints: [
    'DMARC (RFC 9989) ties SPF and DKIM to the From domain: a pass needs at least one passing and aligned identifier.',
    'Relaxed alignment (default) needs the same Organizational Domain; strict needs identical domains.',
    'Policy is discovered at _dmarc.<domain>, falling back to a DNS Tree Walk of at most eight queries.',
    'Tags: p, sp, np, adkim, aspf, t, psd, rua, ruf, fo. pct, rf and ri were removed; t=y signals testing.',
    'Receivers decide disposition; a published reject is a request, not an instruction.',
    'DMARC pass does not mean safe, and DMARC does not stop lookalike domains or compromised accounts.',
  ],
  references: [
    { title: 'RFC 9989 – Domain-Based Message Authentication, Reporting, and Conformance (DMARC)', url: 'https://www.rfc-editor.org/rfc/rfc9989.html', publisher: 'RFC Editor', note: 'Current core specification (May 2026).' },
    { title: 'RFC 9990 – DMARC Aggregate Reporting', url: 'https://www.rfc-editor.org/rfc/rfc9990.html', publisher: 'RFC Editor' },
    { title: 'RFC 9991 – DMARC Failure Reporting', url: 'https://www.rfc-editor.org/rfc/rfc9991.html', publisher: 'RFC Editor' },
    { title: 'RFC 7489 – DMARC (historical, obsoleted by RFC 9989)', url: 'https://www.rfc-editor.org/rfc/rfc7489.html', publisher: 'RFC Editor', note: 'Useful only for understanding older records and tooling.' },
    { title: 'Set up DMARC', url: 'https://support.google.com/a/answer/2466580', publisher: 'Google Workspace Admin Help' },
    { title: 'Email security and anti-spoofing', url: 'https://www.ncsc.gov.uk/collection/email-security-and-anti-spoofing', publisher: 'NCSC (UK)' },
  ],
  analyserLinks: [
    { label: 'Spoofed bank email', description: 'An exact-domain spoof that fails DMARC alignment.', section: 'authentication', sampleId: 'spoofed-bank' },
    { label: 'Legitimate aligned mail', description: 'Compare with a legitimate message whose DKIM aligns with the From domain.', section: 'authentication', sampleId: 'legitimate-corporate' },
    { label: 'Bulk marketing via a provider', description: 'See how an email service provider’s identifiers align (or not) with the brand domain.', section: 'identity', sampleId: 'bulk-marketing' },
  ],
}

export default chapter
