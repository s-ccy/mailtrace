import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch10',
  pathId: 'soc',
  number: 10,
  title: 'DKIM Fundamentals and Cryptographic Verification',
  summary: 'Learn how DomainKeys Identified Mail signs selected header fields and the body, how a verifier retrieves the public key and checks the signature, and what a DKIM pass or fail does and does not tell an investigator.',
  audience: 'SOC analysts, email security engineers and incident responders who interpret or independently verify DKIM signatures.',
  difficulty: 'advanced',
  estimatedMinutes: 40,
  introduction: [
    'SPF authorises a server; DKIM signs a message. That difference makes DKIM the more durable of the two authentication mechanisms. A DKIM signature travels inside the message as a header field, so it can be checked by any system that later handles the message – including after forwarding – provided the signed parts have not been changed.',
    'DKIM is defined in RFC 6376, with cryptographic updates in RFC 8301 (which retired SHA-1 and set minimum RSA key sizes) and RFC 8463 (which added Ed25519 signatures). It lets a domain – the **Signing Domain Identifier**, given in the `d=` tag – take responsibility for a message. A verifier fetches the domain’s public key from DNS, recomputes hashes of the signed content, and checks the signature.',
    'For analysts, DKIM answers two specific questions: *which domain vouched for this message?* and *have the signed parts changed since that domain signed it?* It does not answer whether the visible sender is genuine, whether the content is safe or whether the signing domain is trustworthy. This chapter builds a precise understanding of the mechanism so that you can read DKIM results correctly and, when needed, verify them yourself.',
  ],
  objectives: [
    'Identify and explain the main tags of a `DKIM-Signature` header field (v, a, d, s, h, bh, b, c, i, t, x, l).',
    'Describe how the public key is located in DNS using the selector and the `_domainkey` label.',
    'Explain the signing and verification process, including body hash, header hash and canonicalisation.',
    'Interpret DKIM results (pass, fail, neutral, policy, none, temperror, permerror) and common causes of failure.',
    'State the security meaning and limits of a DKIM pass, including replay and unaligned signatures.',
    'Distinguish a reported DKIM result from an independently verified one in case notes.',
  ],
  prerequisites: [
    'Path C chapter 9 (SPF), for the contrast between server authorisation and message signing.',
    'Path C chapters 2–4 on message format and header fields, including header folding.',
    'A basic understanding of public-key cryptography: private keys sign, public keys verify; hashes detect change.',
  ],
  sections: [
    {
      id: 'dkim-purpose',
      title: 'What DKIM does',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'DKIM is like a tamper-checking seal placed on selected parts of an email by a domain. The receiver can use a published public key to check the seal. A successful check identifies a signing domain and shows that the protected parts still match what it signed; it does not mean the message is honest or that the signer is the person named in From.',
        },
        {
          type: 'paragraph',
          text: 'A DKIM signer – typically the sending organisation’s outbound mail system or an email service provider acting for it – chooses a set of header fields and the body, computes cryptographic hashes over them, and signs the result with a private key. It then prepends a `DKIM-Signature:` header field containing the signature and the parameters a verifier needs. The matching public key is published in DNS under the signing domain.',
        },
        {
          type: 'paragraph',
          text: 'Any later system can verify the signature. If it verifies, two things are established: the owner of the domain in `d=` (or someone holding its private key) took responsibility for the message, and the signed header fields and body have not been altered in ways that the chosen canonicalisation does not tolerate. RFC 6376 deliberately frames this as *responsibility*, not as authorship or endorsement.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'A DKIM pass is not a verdict of safety',
          text: 'Attackers sign their own mail. Any domain – including one registered yesterday for a phishing campaign – can publish a key and produce valid signatures. A compromised legitimate mailbox also produces perfectly signed messages. DKIM tells you *who signed*; deciding whether that signer should be trusted, and whether the signer relates to the visible From domain, is a separate step (DMARC alignment and reputation).',
        },
        {
          type: 'table',
          caption: 'DKIM compared with SPF',
          headers: ['Aspect', 'SPF', 'DKIM'],
          rows: [
            ['What is authenticated', 'A host’s permission to use a domain in the envelope', 'A domain’s responsibility for signed message content'],
            ['Where evidence lives', 'The SMTP connection (client IP) and DNS', 'A header field in the message, plus DNS'],
            ['Survives forwarding?', 'Usually not', 'Usually yes, unless signed content is modified'],
            ['Identity used by DMARC', 'MAIL FROM domain', 'Signing domain in `d=`'],
            ['Can be checked later?', 'Only approximately – the original IP and DNS state matter', 'Yes, while the public key remains published'],
          ],
        },
      ],
    },
    {
      id: 'signature-anatomy',
      title: 'Anatomy of a DKIM-Signature header field',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'The `DKIM-Signature:` field is a list of `tag=value` pairs separated by semicolons. The same tag-list syntax is used for DKIM key records and for DMARC records, so learning it once pays off three times.',
        },
        {
          type: 'example',
          title: 'A synthetic DKIM signature',
          text: 'Fabrikam’s outbound system signed this message. Values are shortened for readability; real `b=` and `bh=` values are long base64 strings.',
          code: [
            'DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=fabrikam.example;',
            '    s=s2026; t=1797238438; x=1797843238;',
            '    h=from:from:to:subject:date:message-id:mime-version:content-type;',
            '    bh=2jUSOH9NhtVGCQWNr9BrIAPreKQjO6Sn7XIkfJVOzv8=;',
            '    b=dzdVyOfAKCdLXdJOc9G2q8LoXSlEniSbav+yuU4zGeeruD00lszZVoG4ZHRNiYzR...',
            '',
            'Public key lookup:  s2026._domainkey.fabrikam.example  TXT',
            '    "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA..."',
          ].join('\n'),
        },
        {
          type: 'table',
          caption: 'Main DKIM-Signature tags (RFC 6376 section 3.5)',
          headers: ['Tag', 'Meaning', 'Investigative relevance'],
          rows: [
            ['`v=`', 'Version; must be `1`.', 'Anything else makes the signature invalid.'],
            ['`a=`', 'Algorithm: `rsa-sha256` or `ed25519-sha256`.', '`rsa-sha1` must not be treated as valid (RFC 8301).'],
            ['`d=`', 'Signing Domain Identifier (SDID).', 'The domain taking responsibility; compared with the From domain by DMARC.'],
            ['`s=`', 'Selector.', 'Locates the key at `<selector>._domainkey.<d>`; often reveals the sending service.'],
            ['`h=`', 'Signed header fields, in order.', 'Fields not listed can be added or changed without breaking the signature.'],
            ['`bh=`', 'Hash of the canonicalised body.', 'A mismatch means the body changed after signing.'],
            ['`b=`', 'The signature itself.', 'Covers the listed headers and the DKIM-Signature field (with `b=` empty).'],
            ['`c=`', 'Canonicalisation for header/body: `simple` or `relaxed`. Default `simple/simple`.', 'Relaxed tolerates whitespace and case changes in header names.'],
            ['`i=`', 'Agent or User Identifier (AUID); must be within `d=`.', 'Optional; often omitted or set to `@d`.'],
            ['`t=` / `x=`', 'Signature timestamp and expiry (Unix time).', 'An expired signature should not verify; timestamps can help timelines.'],
            ['`l=`', 'Body length limit: only the first N bytes are signed.', 'Risky: content can be appended after the signed portion.'],
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Why is `from` listed twice?',
          text: 'Listing a header name in `h=` more times than it appears in the message signs the *absence* of further instances. This practice, often called over-signing, prevents someone adding a second `From:` field after signing without invalidating the signature. RFC 6376 requires that `From:` is always signed.',
        },
      ],
    },
    {
      id: 'sign-and-verify',
      title: 'Signing and verification step by step',
      level: 'core',
      blocks: [
        {
          type: 'diagram',
          title: 'DKIM verification',
          description: 'How a verifier checks one DKIM-Signature header field. Each signature on a message is evaluated independently.',
          steps: [
            { label: 'Parse the DKIM-Signature field', detail: 'Check required tags (v, a, b, bh, d, h, s) and syntax; reject unsupported algorithms. Errors → permerror.' },
            { label: 'Retrieve the public key', detail: 'Query TXT at selector._domainkey.d (e.g. s2026._domainkey.fabrikam.example). No key → permerror; DNS failure → temperror; empty p= → key revoked.' },
            { label: 'Canonicalise and hash the body', detail: 'Apply simple or relaxed body canonicalisation, honour l= if present, and compute the hash. Compare with bh=. Mismatch → fail (body hash did not verify).' },
            { label: 'Canonicalise the signed headers', detail: 'Select header fields listed in h=, from the bottom of the header block upwards for repeated names, and canonicalise them.' },
            { label: 'Add the signature field itself', detail: 'Append the DKIM-Signature field with the b= value emptied.' },
            { label: 'Verify the signature', detail: 'Use the public key to check b= over the header hash. Success → pass; failure → fail (signature did not verify).' },
            { label: 'Record the result', detail: 'The verifier adds dkim=… with header.d (and often header.s, header.i) to Authentication-Results.' },
          ],
        },
        {
          type: 'subheading',
          text: 'Canonicalisation',
        },
        {
          type: 'paragraph',
          text: 'Mail systems sometimes make harmless changes in transit: re-folding long header lines, changing the case of header names, or altering trailing whitespace. Canonicalisation converts the content into a standard form before hashing so that such changes do not break the signature. **Simple** tolerates almost nothing (for the body, only trailing empty lines). **Relaxed** lower-cases header names, unfolds header values, collapses runs of whitespace and removes trailing whitespace. Most signers use `relaxed/relaxed`.',
        },
        {
          type: 'callout',
          tone: 'simplification',
          title: 'Simplified model',
          text: 'The steps above omit details such as the order in which repeated header fields are selected, the handling of `z=` copied headers and key-record flags. They are accurate enough to reason about failures; consult RFC 6376 sections 3.4 and 6 when you need exact behaviour, for example when building a verifier.',
        },
        {
          type: 'subheading',
          text: 'DKIM results',
        },
        {
          type: 'table',
          caption: 'DKIM results as recorded in Authentication-Results (RFC 8601 section 2.7.1)',
          headers: ['Result', 'Meaning', 'Common causes'],
          rows: [
            ['pass', 'The signature verified.', 'Normal signed mail.'],
            ['fail', 'The signature did not verify.', 'Content modified after signing (footers, link rewriting, encoding changes), wrong key, or forgery.'],
            ['neutral', 'The signature could not be processed for a reason not covered by other results, e.g. a syntax error.', 'Malformed signature fields.'],
            ['policy', 'The signature verified but was unacceptable under local policy.', 'Signature too old, weak key, or unsigned required fields.'],
            ['none', 'The message was not signed.', 'Many smaller senders; some internal mail.'],
            ['temperror', 'A transient error, usually DNS.', 'Key lookup timed out.'],
            ['permerror', 'A permanent error.', 'Key record missing, malformed, or revoked; unsupported algorithm.'],
          ],
        },
        {
          type: 'paragraph',
          text: 'A message may carry several signatures – for example one from the author’s domain and one from an email service provider. Each is evaluated independently and Authentication-Results normally lists one `dkim=` clause per signature. One failing signature does not cancel another passing one, and DMARC passes if any passing signature aligns with the From domain.',
        },
      ],
    },
    {
      id: 'interpreting-results',
      title: 'Interpreting DKIM in an investigation',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'The first question is always *whose signature?* A `dkim=pass header.d=mailer.example` on a message claiming to be from `northwind-bank.example` tells you that `mailer.example` signed it – nothing about Northwind Bank. Read `header.d` (and the `d=` tag of the signature) before you read the result.',
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'Find the Authentication-Results field added by your own border infrastructure and list every `dkim=` clause with its `header.d` and `header.s`.',
            'Match each clause to a `DKIM-Signature` field in the message by `d=` and `s=`.',
            'For each pass, ask whether `d=` equals or shares an organisational domain with the From domain. Unaligned passes support only the claim that the signing domain handled the message.',
            'For each fail, identify the likely cause: did a gateway, list or forwarder modify the body (footer, banner, link rewriting) or the subject (tag such as “[EXTERNAL]”)? Inspect the `h=` list and the hops after signing.',
            'Note the selector. Selectors often identify the sending platform, which helps decide whether the source is a known service the organisation uses.',
            'Record provenance: “reported by mx1.contoso.example” is different from “independently verified using the published key on 22 December 2026”.',
          ],
        },
        {
          type: 'example',
          title: 'A failure caused by your own gateway',
          text: 'Contoso’s gateway adds a warning banner to the top of external messages *after* verification. The verification result was recorded before the change, so the reported result is pass. If an analyst later re-verifies the message from the user’s mailbox, the body hash no longer matches.',
          code: [
            'Authentication-Results: mx1.contoso.example;',
            '    dkim=pass header.d=fabrikam.example header.s=s2026 header.b=dzdVyOfA',
            '',
            'Independent re-verification of the delivered copy:',
            '    dkim=fail (body hash did not verify) header.d=fabrikam.example',
            '    Cause: banner "CAUTION: This email originated outside Contoso" inserted into the body',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Independent verification and its limits',
          text: 'Re-verifying a signature yourself needs the public key, which means a DNS lookup – an external action that should be deliberate, logged and, in MailTrace, only performed when you explicitly enable online checks. The key published today may differ from the key at delivery: rotated or revoked selectors cause failures that say nothing about the original message. Record the date, resolver and outcome.',
        },
      ],
    },
    {
      id: 'crypto-details',
      title: 'Algorithms, keys and known weaknesses',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'RFC 6376 originally allowed both `rsa-sha1` and `rsa-sha256`. RFC 8301 updated the requirements: signers must use `rsa-sha256`, `rsa-sha1` must not be used for signing or verifying, signers must use RSA keys of at least 1024 bits and should use at least 2048 bits, and verifiers must not treat signatures made with smaller keys as valid. RFC 8463 added `ed25519-sha256`, with the key published as `k=ed25519`. Ed25519 keys are short enough to fit easily in a DNS TXT record; signers adopting them typically also sign with RSA, because not every verifier supports Ed25519.',
        },
        {
          type: 'table',
          caption: 'Key record tags (RFC 6376 section 3.6.1)',
          headers: ['Tag', 'Meaning'],
          rows: [
            ['`v=DKIM1`', 'Version; recommended, must be first if present.'],
            ['`k=`', 'Key type: `rsa` (default) or `ed25519`.'],
            ['`p=`', 'Base64 public key. An empty value means the key has been revoked.'],
            ['`h=`', 'Acceptable hash algorithms (optional).'],
            ['`t=`', 'Flags: `y` means the domain is testing DKIM; `s` means the `i=` domain must exactly equal `d=`.'],
            ['`s=`', 'Service type, e.g. `email` or `*` (optional).'],
          ],
        },
        {
          type: 'subheading',
          text: 'Weaknesses an analyst should know',
        },
        {
          type: 'list',
          items: [
            '**Replay.** A validly signed message can be re-sent to many other recipients without breaking the signature, because the envelope is not signed. Large-scale replay of a message originally signed by a reputable domain is a known abuse pattern; DKIM alone cannot detect it. Look for envelope recipients and routing that do not match the visible `To:` field.',
            '**Unsigned headers.** Fields not in `h=` can be added later. If `Subject:` or `Reply-To:` were not signed, they may have been inserted after signing.',
            '**The `l=` tag.** If only part of the body is signed, extra content can be appended without breaking the signature. Treat `l=` on a suspicious message as a reason for closer inspection of the body.',
            '**Weak or leaked keys.** Short RSA keys can be factored; a leaked private key lets anyone sign as the domain until the selector is revoked.',
            '**Testing flag.** `t=y` in the key record asks verifiers not to treat failures differently from unsigned mail; it does not make a pass less valid.',
          ],
        },
        {
          type: 'paragraph',
          text: 'None of these weaknesses means DKIM is unreliable. They mean a DKIM pass establishes exactly what it claims – that a particular domain signed particular content – and no more. Combined with alignment, reputation and content analysis, it is one of the strongest signals available in email investigation.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'DKIM', definition: 'DomainKeys Identified Mail (RFC 6376): a method for a domain to take responsibility for a message by signing selected header fields and the body.', glossaryId: 'dkim' },
    { term: 'Signing Domain Identifier (SDID)', definition: 'The domain in the d= tag of a DKIM signature; the identity DMARC compares with the From domain.' },
    { term: 'Selector', definition: 'The s= tag value used to locate the public key at selector._domainkey.domain; lets a domain use several keys.' },
    { term: 'Body hash (bh=)', definition: 'A hash of the canonicalised message body, included in the signature; a mismatch shows the body changed.' },
    { term: 'Canonicalisation', definition: 'Converting header fields and body into a standard form (simple or relaxed) before hashing so that benign transit changes do not break signatures.' },
    { term: 'Over-signing', definition: 'Listing a header field in h= more times than it occurs, to prevent additional instances being added after signing.' },
    { term: 'Alignment', definition: 'The DMARC requirement that an authenticated domain (DKIM d= or SPF MAIL FROM) matches the From domain, strictly or by organisational domain.', glossaryId: 'alignment' },
    { term: 'Header From', definition: 'The author address in the From: field; DKIM requires it to be signed but does not validate it.', glossaryId: 'header-from' },
    { term: 'Authentication-Results', definition: 'The header field in which a receiving system records its DKIM, SPF and DMARC results.', glossaryId: 'authentication-results' },
  ],
  misconceptions: [
    {
      misconception: 'DKIM pass means the message is from the company in the From address.',
      correction: 'DKIM pass means the domain in d= signed it. That domain may be unrelated to the From domain; only DMARC alignment connects them.',
    },
    {
      misconception: 'DKIM encrypts the email.',
      correction: 'DKIM signs content; it does not encrypt it. Anyone handling the message can read it. Transport encryption is provided separately by TLS.',
    },
    {
      misconception: 'A DKIM fail proves tampering by an attacker.',
      correction: 'Most failures are caused by legitimate systems modifying content after signing: mailing list footers, security banners, link rewriting or re-encoding. Investigate the mail path first.',
    },
    {
      misconception: 'If I re-verify a signature today and it fails, the original message was forged.',
      correction: 'Keys are rotated and revoked, and your copy may have been modified by your own gateway. A later failure is evidence about today’s key and today’s copy, not necessarily about the message at delivery.',
    },
    {
      misconception: 'Every header in the message is protected by the signature.',
      correction: 'Only fields listed in h= are signed. Unsigned fields, including Received and often Reply-To, can be added or changed without affecting the result.',
    },
  ],
  exercise: {
    title: 'Whose signature is it?',
    scenario: 'A message claiming to be a Northwind Bank security alert (`From: Northwind Bank <alerts@northwind-bank.example>`) was reported by a user. Contoso’s gateway added: `dkim=pass header.d=bulk-sender.example header.s=k1; dkim=fail (body hash did not verify) header.d=northwind-bank.example header.s=nwb2026; dmarc=fail header.from=northwind-bank.example`. The message has two DKIM-Signature fields. The `h=` list of the northwind-bank.example signature is `from:to:subject:date`.',
    tasks: [
      'What does the passing signature establish?',
      'Give two possible explanations for the failing northwind-bank.example signature.',
      'Why did DMARC fail even though one signature passed?',
      'What would you check next to decide between your explanations?',
    ],
    solution: [
      'It establishes that `bulk-sender.example` took responsibility for the message and that the content it signed has not changed. It says nothing about Northwind Bank because the domains are unrelated.',
      'Either the attacker copied a genuine Northwind Bank signature from another message and changed the body (the body hash then fails), or a genuine Northwind message was modified in transit by a list, forwarder or gateway after signing.',
      'DMARC requires a passing signature whose d= aligns with the From domain. The passing signature is from an unaligned domain; the aligned one failed.',
      'Inspect the Received chain for forwarders or lists between signing and your gateway; compare the body with known genuine Northwind alerts; check the `t=` timestamp against the Date field and delivery time (an old timestamp suggests a copied signature); look at URLs and the Reply-To; search mail logs for other recipients.',
    ],
    analyserLink: {
      label: 'Analyse a DKIM failure',
      description: 'Inspect a related modified newsletter with one failing signature; it differs from the two-signature exercise scenario.',
      section: 'authentication',
      sampleId: 'dkim-fail',
    },
  },
  quiz: [
    {
      id: 'soc-ch10-q1',
      question: 'Where does a verifier find the public key for `d=fabrikam.example; s=s2026`?',
      options: [
        { id: 'a', text: 'In a TXT record at `s2026._domainkey.fabrikam.example`', correct: true, explanation: 'Correct. The key lives at selector._domainkey.domain.' },
        { id: 'b', text: 'In the `b=` tag of the signature', correct: false, explanation: '`b=` holds the signature, not the public key. Embedding the key would let an attacker supply their own.' },
        { id: 'c', text: 'In a TXT record at `_dmarc.fabrikam.example`', correct: false, explanation: 'That is where DMARC policy records are published.' },
        { id: 'd', text: 'In the SPF record of fabrikam.example', correct: false, explanation: 'SPF records list authorised hosts; they do not contain DKIM keys.' },
      ],
    },
    {
      id: 'soc-ch10-q2',
      question: 'A mailing list adds a footer to every message. What is the usual effect on the original author’s DKIM signature?',
      options: [
        { id: 'a', text: 'No effect, because DKIM only signs header fields', correct: false, explanation: 'DKIM signs the body too, via the body hash in bh=.' },
        { id: 'b', text: 'The body hash no longer matches, so the signature fails', correct: true, explanation: 'Correct. Unless l= limited the signed length, appended content changes the body hash.' },
        { id: 'c', text: 'The signature becomes neutral', correct: false, explanation: 'Neutral relates to unprocessable signatures; a hash mismatch is a fail.' },
        { id: 'd', text: 'The list’s own signature replaces the original and the original passes', correct: false, explanation: 'A list may add its own signature, but that does not repair the original one.' },
      ],
    },
    {
      id: 'soc-ch10-q3',
      question: 'What does a verified DKIM signature with `d=mailer.example` on a message `From: payroll@contoso-payroll.example` prove?',
      options: [
        { id: 'a', text: 'That Contoso Payroll sent the message', correct: false, explanation: 'The signing domain is unrelated to the From domain, so nothing about Contoso Payroll is proven.' },
        { id: 'b', text: 'That mailer.example took responsibility for the message and the signed content is unchanged', correct: true, explanation: 'Correct. That is precisely the DKIM claim.' },
        { id: 'c', text: 'That the message is safe to open', correct: false, explanation: 'DKIM carries no judgement about content safety.' },
        { id: 'd', text: 'That DMARC will pass', correct: false, explanation: 'DMARC requires alignment with the From domain, which is absent here.' },
      ],
    },
    {
      id: 'soc-ch10-q4',
      question: 'According to RFC 8301, how should a verifier treat a signature using `a=rsa-sha1`?',
      options: [
        { id: 'a', text: 'As valid but weak', correct: false, explanation: 'RFC 8301 goes further: rsa-sha1 must not be used for signing or verifying.' },
        { id: 'b', text: 'As not valid', correct: true, explanation: 'Correct. RFC 8301 retired SHA-1 for DKIM.' },
        { id: 'c', text: 'As valid only if the key is 2048 bits', correct: false, explanation: 'Key length does not rescue a SHA-1 signature.' },
        { id: 'd', text: 'As equivalent to ed25519-sha256', correct: false, explanation: 'Ed25519-SHA256 is a modern algorithm added by RFC 8463.' },
      ],
    },
    {
      id: 'soc-ch10-q5',
      question: 'Why do many signers list `from` twice in the `h=` tag?',
      options: [
        { id: 'a', text: 'To sign the From field with two different algorithms', correct: false, explanation: 'One signature uses one algorithm; h= lists fields, not algorithms.' },
        { id: 'b', text: 'Because RFC 6376 requires every field to be listed twice', correct: false, explanation: 'There is no such requirement; only From must be signed.' },
        { id: 'c', text: 'To prevent an extra From field being added after signing without breaking the signature', correct: true, explanation: 'Correct. Listing a field more times than it occurs signs the absence of further instances.' },
        { id: 'd', text: 'To make the From address appear twice in mail clients', correct: false, explanation: 'h= has no effect on display.' },
      ],
    },
    {
      id: 'soc-ch10-q6',
      question: 'You re-verify a two-year-old message today and DKIM returns permerror because no key exists at the selector. What is the best conclusion?',
      options: [
        { id: 'a', text: 'The message was forged at the time', correct: false, explanation: 'Selectors are routinely retired; a missing key today does not show the original signature was invalid.' },
        { id: 'b', text: 'The key has probably been rotated or removed; rely on the result recorded at delivery and note the limitation', correct: true, explanation: 'Correct. Independent verification is time-dependent; record when and how you checked.' },
        { id: 'c', text: 'DKIM is unreliable and should be ignored', correct: false, explanation: 'DKIM remains reliable evidence when its limits are understood.' },
        { id: 'd', text: 'The message must have been modified by your gateway', correct: false, explanation: 'Modification produces a hash mismatch (fail), not a missing key (permerror).' },
      ],
    },
    {
      id: 'soc-ch10-q7',
      question: 'Which property of DKIM makes replay attacks possible?',
      options: [
        { id: 'a', text: 'The envelope recipients are not part of the signature', correct: true, explanation: 'Correct. A signed message can be re-sent to new recipients without invalidating the signature.' },
        { id: 'b', text: 'The signature uses a hash function', correct: false, explanation: 'Hashing is what lets changes be detected; it is not the cause of replay.' },
        { id: 'c', text: 'The public key is published in DNS', correct: false, explanation: 'Publishing the public key is necessary for verification and does not enable replay.' },
        { id: 'd', text: 'Relaxed canonicalisation ignores the body', correct: false, explanation: 'Relaxed canonicalisation normalises whitespace; it does not ignore the body.' },
      ],
    },
  ],
  summaryPoints: [
    'DKIM lets a signing domain (d=) take responsibility for a message by signing selected header fields and the body.',
    'The public key is published at selector._domainkey.domain; empty p= means revoked.',
    'Verification checks the body hash (bh=) and the signature (b=) over canonicalised headers listed in h=.',
    'DKIM usually survives forwarding but breaks when signed content is changed, for example by list footers or banners.',
    'A pass proves who signed, not who the visible sender is, nor that content is safe; alignment and context are needed.',
    'Record whether a result was reported or independently verified, and when; keys and copies change over time.',
  ],
  references: [
    { title: 'RFC 6376 – DomainKeys Identified Mail (DKIM) Signatures', url: 'https://www.rfc-editor.org/rfc/rfc6376.html', publisher: 'RFC Editor', note: 'Signature tags, key records, canonicalisation and verification.' },
    { title: 'RFC 8301 – Cryptographic Algorithm and Key Usage Update to DKIM', url: 'https://www.rfc-editor.org/rfc/rfc8301.html', publisher: 'RFC Editor', note: 'Retires rsa-sha1 and sets minimum RSA key sizes.' },
    { title: 'RFC 8463 – A New Cryptographic Signature Method for DKIM', url: 'https://www.rfc-editor.org/rfc/rfc8463.html', publisher: 'RFC Editor', note: 'Adds ed25519-sha256.' },
    { title: 'RFC 8601 – Message Header Field for Indicating Message Authentication Status', url: 'https://www.rfc-editor.org/rfc/rfc8601.html', publisher: 'RFC Editor', note: 'How DKIM results are recorded.' },
    { title: 'Set up DKIM', url: 'https://support.google.com/a/answer/174124', publisher: 'Google Workspace Admin Help' },
    { title: 'Set up DKIM to sign mail from your Microsoft 365 domain', url: 'https://learn.microsoft.com/en-us/defender-office-365/email-authentication-dkim-configure', publisher: 'Microsoft Learn' },
  ],
  analyserLinks: [
    { label: 'Verifiable DKIM signature', description: 'Inspect the signature tags of a message whose DKIM signature can be independently verified.', section: 'authentication', sampleId: 'dkim-verifiable' },
    { label: 'Failing DKIM signature', description: 'See how a body-hash failure is reported and explained.', section: 'authentication', sampleId: 'dkim-fail' },
    { label: 'Mailing list modifications', description: 'Observe how list processing affects DKIM and other results.', section: 'authentication', sampleId: 'mailing-list' },
  ],
}

export default chapter
