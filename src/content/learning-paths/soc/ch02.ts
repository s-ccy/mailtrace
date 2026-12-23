import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch02',
  pathId: 'soc',
  number: 2,
  title: 'Internet Message Format and MIME',
  summary: 'Read RFC 5322 syntax and the MIME structure of a message precisely enough to decode hidden display names, find the real attachment type and spot content that differs between parts.',
  audience: 'SOC analysts and email investigators who need to read raw message source confidently.',
  difficulty: 'intermediate',
  estimatedMinutes: 35,
  introduction: [
    'Chapter 1 described a message as a header section, an empty line and a body. This chapter zooms in on the grammar of each of those pieces. RFC 5322 defines how header fields, addresses and dates are written; the MIME specifications (RFC 2045 to RFC 2049, plus RFC 2047, RFC 2183 and RFC 2231) define how a body becomes a tree of typed parts and how non-ASCII text is carried in headers.',
    'Why does an analyst need this level of detail? Because phishing relies on the gap between what a mail client *shows* and what the message *contains*. A display name can be base64-encoded so that a simple keyword search misses it. An attachment can be declared as a PDF while its name ends in `.html`. The plain-text alternative can contain a different link from the HTML alternative. Each of these tricks is visible only to someone who can read the raw structure.',
    'The goal is not to memorise ABNF grammars, but to recognise the constructs you will meet daily and to know which ones are security-relevant.',
  ],
  objectives: [
    'Parse RFC 5322 address syntax, including display names, angle addresses, groups and comments.',
    'Decode RFC 2047 encoded words in both base64 (B) and quoted-printable (Q) forms.',
    'Describe the MIME header fields: MIME-Version, Content-Type, Content-Transfer-Encoding and Content-Disposition.',
    'Walk a multipart MIME tree and identify alternative, mixed, related and embedded message parts.',
    'Explain how transfer encodings can obscure indicators such as URLs and file names.',
    'Recognise structural anomalies that warrant a finding, such as mismatched attachment names and types.',
  ],
  prerequisites: [
    'Chapter 1 – Anatomy of an Email Message.',
    'Comfort reading plain text source and basic familiarity with base64 as an encoding.',
  ],
  sections: [
    {
      id: 'rfc5322-syntax',
      title: 'RFC 5322 essentials: fields, folding and comments',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'A header field is a name, a colon and a body. The name consists of printable ASCII characters other than the colon; the body runs until the end of the (unfolded) line. Long bodies may be **folded** by inserting CRLF before any whitespace, so a line starting with a space or tab continues the previous field. Before interpreting a field, a parser removes those CRLFs — this is **unfolding**.',
        },
        {
          type: 'paragraph',
          text: 'Structured fields such as `From:`, `Date:` and `Message-ID:` follow strict grammars, and many of them allow **comments**: text in parentheses that carries no semantic meaning. `Date: Tue, 15 Dec 2026 09:13:58 +0000 (UTC)` contains the comment `(UTC)`. Comments can nest and can appear in surprising places, which is why naive regular expressions often extract the wrong value. Unstructured fields such as `Subject:` are free text.',
        },
        {
          type: 'paragraph',
          text: 'The `Date:` field uses a fixed format: optional day name, day, month abbreviation, four-digit year, time and a numeric zone offset such as `+0100`. RFC 5322 also lists obsolete forms (two-digit years, alphabetic zones such as `GMT` or `EST`) that receivers must accept. The sender chooses the date freely, so treat it as a claim; chapter 7 shows how to compare it with trace timestamps.',
        },
        {
          type: 'paragraph',
          text: '`Message-ID:` takes the form `<left@right>`, where the right-hand side is often a domain name of the generating host. It should be globally unique. Mail systems frequently log it, which makes it the best key for searching for the same message across mailboxes and gateways during scoping.',
        },
      ],
    },
    {
      id: 'addresses',
      title: 'Address syntax and the display name problem',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'RFC 5322 allows a mailbox to be written as a bare **addr-spec** (`local-part@domain`) or as a **name-addr**: an optional **display name** followed by an addr-spec in angle brackets. Address lists separate mailboxes with commas, and a **group** syntax (`Group name: member1, member2;`) can name a list of recipients, including an empty one such as `undisclosed-recipients:;`.',
        },
        {
          type: 'table',
          caption: 'Valid address forms you will encounter',
          headers: ['Form', 'Example', 'What the user typically sees'],
          rows: [
            ['addr-spec', '`accounts@fabrikam.example`', 'The address itself'],
            ['name-addr', '`Fabrikam Accounts <accounts@fabrikam.example>`', 'Often only “Fabrikam Accounts”'],
            ['Quoted display name', '`"Morgan, Alex" <alex.morgan@contoso.example>`', 'Morgan, Alex'],
            ['Display name containing an address', '`"payments@northwind-bank.example" <x7@mailer.test>`', 'Frequently just the fake address in the display name'],
            ['Group', '`undisclosed-recipients:;`', 'An empty recipient list (common with Bcc)'],
            ['Comment', '`accounts@fabrikam.example (Accounts team)`', 'Varies by client'],
          ],
        },
        {
          type: 'paragraph',
          text: 'The display name is entirely under the sender’s control and is the field most users actually read. Many mobile clients hide the address and show only the name. Attackers therefore put a trusted brand, a colleague’s name, or even a complete trusted *email address* inside the display name while the real address belongs to an unrelated domain. Always evaluate the addr-spec, never the display name, when deciding who the sender claims to be.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Display name impersonation is not caught by SPF, DKIM or DMARC',
          text: 'DMARC protects the domain in the From address. It says nothing about the display name. A message from `"Northwind Bank" <alerts@unrelated.test>` can pass all three checks for `unrelated.test` while visually impersonating Northwind Bank.',
        },
      ],
    },
    {
      id: 'encoded-words',
      title: 'Encoded words: non-ASCII text in headers',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'The original header grammar only allows ASCII. RFC 2047 introduced **encoded words** so that unstructured text (subjects, display names, comments) can contain other characters. An encoded word looks like `=?charset?encoding?encoded-text?=`, where the encoding is `B` (base64) or `Q` (a quoted-printable variant in which `_` represents a space). Each encoded word may be at most 75 characters long; longer text is split into several encoded words, and whitespace between adjacent encoded words is ignored when decoding.',
        },
        {
          type: 'example',
          title: 'Decoding an obscured From field',
          text: 'The raw header below hides the brand name from simple text searches. Decoding the base64 encoded word reveals the display name “Northwind Bank Security”, while the actual address belongs to an unrelated domain. The Q-encoded subject decodes to “Account – Action required”, where the dash is the en dash character U+2013 encoded as three UTF-8 bytes.',
          code: [
            'From: =?utf-8?B?Tm9ydGh3aW5kIEJhbmsgU2VjdXJpdHk=?= <alerts@nw-secure-mail.example>',
            'Subject: =?utf-8?Q?Account_=E2=80=93_Action_required?=',
            '',
            'Decoded:',
            'From: Northwind Bank Security <alerts@nw-secure-mail.example>',
            'Subject: Account – Action required',
          ].join('\n'),
        },
        {
          type: 'paragraph',
          text: 'Encoded words are legitimate and extremely common for non-English names. They are security-relevant because they hide content from keyword rules and because the decoded text can contain look-alike characters from other scripts. Internationalised email (RFC 6532) goes further and allows raw UTF-8 in headers between systems that negotiate the SMTPUTF8 extension. In both cases, decode first, then analyse.',
        },
      ],
    },
    {
      id: 'mime-structure',
      title: 'MIME: typed parts and multipart trees',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'A MIME message declares `MIME-Version: 1.0` and gives the body a `Content-Type`. A media type has a top-level type and a subtype (`text/plain`, `image/png`, `application/pdf`) plus optional parameters such as `charset` or `name`. If no `Content-Type` is present, RFC 2045 says to assume `text/plain; charset=us-ascii`.',
        },
        {
          type: 'paragraph',
          text: 'Composite types contain other entities. A `multipart/*` body is split into parts by a **boundary** string given as a parameter. Each part starts with a line consisting of two hyphens followed by the boundary, has its own headers, an empty line and content. The final delimiter adds two more hyphens at the end. Text before the first boundary (the preamble) and after the last (the epilogue) is ignored by conforming parsers.',
        },
        {
          type: 'table',
          caption: 'Multipart and message subtypes that matter in investigations',
          headers: ['Type', 'Meaning', 'Investigative angle'],
          rows: [
            ['`multipart/mixed`', 'Independent parts, typically body plus attachments', 'Where attachments usually live'],
            ['`multipart/alternative`', 'The same content in different formats; the client shows the last one it supports (usually HTML)', 'Compare text and HTML versions; links or wording that differ are suspicious'],
            ['`multipart/related`', 'An HTML part plus resources it references (inline images via `cid:`)', 'Inline images can contain the actual lure text, evading text analysis'],
            ['`multipart/signed`, `multipart/encrypted`', 'S/MIME or OpenPGP security', 'Signature validity is separate from DKIM'],
            ['`message/rfc822`', 'A complete embedded email', 'Reports forwarded as attachments; also used to nest a lure inside a benign wrapper'],
            ['`text/calendar`', 'Calendar invitation', 'Meeting invitations can carry links and appear on calendars automatically'],
          ],
        },
        {
          type: 'diagram',
          title: 'Typical MIME tree of a phishing message with an attachment',
          description: 'A depth-first view of a multipart/mixed message containing alternative bodies and one attachment.',
          steps: [
            { label: 'multipart/mixed (root)', detail: 'Boundary "outer". Contains the body and the attachment.' },
            { label: 'multipart/alternative', detail: 'Boundary "alt". Two renderings of the same message.' },
            { label: 'text/plain; charset=utf-8', detail: 'Plain text version shown by text-only clients.' },
            { label: 'text/html; charset=utf-8', detail: 'HTML version shown by most clients; extract its links as text.' },
            { label: 'application/octet-stream; name="remittance.pdf.html"', detail: 'Content-Disposition: attachment. The extension and the declared type disagree — a finding.' },
          ],
        },
        {
          type: 'paragraph',
          text: '`Content-Disposition` (RFC 2183) indicates whether a part should be shown `inline` or treated as an `attachment`, and usually carries a `filename` parameter. RFC 2231 allows parameters to be encoded and split, for example `filename*=utf-8\'\'r%C3%A9sum%C3%A9.pdf`. The file name, the `name` parameter of `Content-Type`, the declared media type and the actual bytes can all disagree. Clients pick different sources to decide how to open a file, so disagreement is worth reporting.',
        },
      ],
    },
    {
      id: 'transfer-encodings',
      title: 'Content-Transfer-Encoding and hidden indicators',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'SMTP was designed for 7-bit text with limited line lengths, so MIME defines **content transfer encodings** to carry other data safely: `7bit`, `8bit` and `binary` (which declare that no encoding was applied), `quoted-printable` (mostly-ASCII text with `=XX` escapes) and `base64` (arbitrary bytes, wrapped at no more than 76 characters per line).',
        },
        {
          type: 'list',
          items: [
            '**Base64 bodies** defeat naive text searches. A URL inside a base64-encoded HTML part will not match a grep for `https://` on the raw file.',
            '**Quoted-printable soft line breaks** — an `=` at the end of a line — split long lines. A URL can be broken across lines, and `=3D` represents a literal `=` character, so query strings look different in the raw source.',
            '**Mismatched encodings** such as a `base64` declaration on a `multipart` entity are invalid (multipart parts must use 7bit, 8bit or binary) and can cause parser disagreement.',
            '**Charset mismatches** can cause mojibake in one tool and clean text in another, hiding or revealing look-alike characters.',
          ],
        },
        {
          type: 'example',
          title: 'A quoted-printable link split across lines',
          text: 'The raw HTML below contains a single link. After decoding (removing soft line breaks and replacing `=3D` with `=`) the destination is `https://payslip-portal.test/login?session=8812`. Searching the raw source for the full URL would fail.',
          code: [
            'Content-Type: text/html; charset=utf-8',
            'Content-Transfer-Encoding: quoted-printable',
            '',
            '<a href=3D"https://payslip-portal.test/log=',
            'in?session=3D8812">View your payslip</a>',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Let the parser decode, then verify',
          text: 'MailTrace decodes transfer encodings and encoded words before extracting URLs and identities, but it also keeps the raw source available. When a finding depends on a decoded value, glance at the raw part to confirm the decoding matches what you expect.',
        },
      ],
    },
    {
      id: 'security-checks',
      title: 'Structural checks for triage',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'When you open a message’s structure during triage, work through a short checklist. None of these items proves malice on its own; together they help you decide how deeply to investigate.',
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'Decode the From display name and compare it with the address domain.',
            'Count the MIME parts. Note every attachment with its declared type, file name and size.',
            'Flag double extensions (`invoice.pdf.html`), executable or script types, HTML attachments, disk images and password-protected archives — all are common delivery vehicles for T1566.001 (Spearphishing Attachment).',
            'Compare the plain-text and HTML alternatives. Different links, or a plain-text part that is empty or generic, can indicate filter evasion.',
            'Look for `message/rfc822` parts. Decide whether the embedded message is the evidence (a user report) or part of the lure.',
            'Note any parsing warnings: missing closing boundaries, invalid encodings, duplicate headers.',
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'MITRE ATT&CK mapping',
          text: 'Delivering a malicious file as an email attachment maps to [T1566.001 Spearphishing Attachment](https://attack.mitre.org/techniques/T1566/001/). Structural indicators support that mapping only when you have evidence the attachment is malicious; an unusual MIME tree on its own is not enough.',
        },
      ],
    },
    {
      id: 'advanced-parser-differentials',
      title: 'Advanced: parser differentials and MIME edge cases',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'Security gateways, mailbox servers and clients each contain their own MIME parser. When they disagree about where a part begins or what it contains, an attacker may be able to show one thing to the filter and another to the user. You do not need to reproduce such techniques, but you should recognise their symptoms in evidence.',
        },
        {
          type: 'list',
          items: [
            '**Duplicate or conflicting Content-Type headers** within one part. Parsers may take the first or the last.',
            '**Boundary strings that appear inside content**, or boundaries that differ only in case or trailing whitespace. RFC 2046 requires boundary matching to be exact and permits trailing whitespace on delimiter lines.',
            '**Missing final delimiter.** Some parsers treat the rest of the file as part of the last part; others discard it.',
            '**Non-empty preamble or epilogue** containing content. Conforming parsers ignore it, but some legacy tools display it.',
            '**RFC 2231 continuations** (`filename*0=`, `filename*1=`) that reassemble into a different extension than a naive parser sees in `filename=`.',
            '**Encoded words in places RFC 2047 forbids**, such as inside quoted strings or in addr-specs. Some clients decode them anyway, others display them literally.',
            '**Deeply nested `message/rfc822` parts.** Resource limits may stop a scanner from reaching the inner message; MailTrace enforces its own limits and reports when they are hit.',
          ],
        },
        {
          type: 'paragraph',
          text: 'In a report, describe these as structural anomalies with the exact raw evidence. Avoid asserting the sender’s intent; an unusual mailer can produce odd MIME by accident. If the anomaly prevented a security control from inspecting content, that is an important observation for detection engineering.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'MIME', definition: 'Multipurpose Internet Mail Extensions, defined in RFC 2045–2049, allowing typed, multipart and non-ASCII message content.', glossaryId: 'mime' },
    { term: 'Display name', definition: 'The free-text phrase before an address in angle brackets, chosen by the sender and often the only part a user sees.' },
    { term: 'Encoded word', definition: 'RFC 2047 syntax (`=?charset?B|Q?text?=`) for carrying non-ASCII text in header fields.' },
    { term: 'Boundary', definition: 'The delimiter string, declared in a multipart Content-Type, that separates the parts of a multipart body.' },
    { term: 'Content-Transfer-Encoding', definition: 'The encoding applied to a part for transport: 7bit, 8bit, binary, quoted-printable or base64.' },
    { term: 'Content-Disposition', definition: 'RFC 2183 field indicating whether a part is inline or an attachment, typically with a file name.' },
    { term: 'Header From', definition: 'The author address in the `From:` field; the identity DMARC evaluates.', glossaryId: 'header-from' },
    { term: 'Homoglyph', definition: 'A character that looks like another, often from a different script, used to imitate trusted names.', glossaryId: 'homoglyph' },
  ],
  misconceptions: [
    {
      misconception: 'If a keyword search of the raw `.eml` file does not find a URL, the message contains no links.',
      correction: 'Bodies are often base64 or quoted-printable encoded. Decode the parts (or use a parser) before searching.',
    },
    {
      misconception: 'The file name of an attachment tells you what kind of file it is.',
      correction: 'The file name, the declared media type and the actual content are independent. Each can be chosen by the sender, and they can disagree.',
    },
    {
      misconception: 'Encoded words in headers are a sign of phishing.',
      correction: 'Encoded words are a normal way to carry non-ASCII text and are extremely common. They become relevant only when the decoded content is deceptive.',
    },
    {
      misconception: 'The plain-text and HTML parts of a multipart/alternative message always say the same thing.',
      correction: 'They are meant to be equivalent, but nothing enforces it. Divergent content or links between alternatives is a useful indicator.',
    },
  ],
  exercise: {
    title: 'Dissect a suspicious attachment message',
    scenario: 'A finance team member reports an email with a “remittance advice” attachment. You have the original message. Your task is to describe its structure precisely without opening the attachment.',
    tasks: [
      'Load the suspicious-attachment sample and open the Overview and Raw views.',
      'Decode the From display name and note the actual address domain.',
      'Draw the MIME tree: list each part’s content type, transfer encoding and disposition.',
      'For each attachment, record the file name, the declared content type and whether they are consistent.',
      'Compare the text and HTML alternatives (if present) for differences in links or wording.',
      'Decide whether the structure supports a T1566.001 mapping, and state what additional evidence you would need.',
    ],
    solution: [
      'Decode any encoded words first; compare the display name with the domain of the addr-spec rather than trusting the name.',
      'The MIME tree should show a multipart/mixed root with a body (possibly multipart/alternative) and at least one attachment part.',
      'An attachment whose name ends in an unexpected extension (for example `.html` after `.pdf`) or whose type does not match its name is a structural finding.',
      'Links that differ between alternatives, or a near-empty plain-text part, are worth recording as indicators.',
      'A T1566.001 association is reasonable only if the attachment is malicious or leads to malicious activity (for example a credential-harvesting HTML page). Structure alone justifies a low-confidence association; sandbox or reputation results from approved tooling would raise confidence.',
    ],
    analyserLink: {
      label: 'Open the suspicious attachment sample',
      description: 'Review the MIME parts, attachment metadata and findings.',
      section: 'overview',
      sampleId: 'suspicious-attachment',
    },
  },
  quiz: [
    {
      id: 'soc-ch02-q1',
      question: 'What does `=?utf-8?B?Q29udG9zbyBQYXlyb2xs?=` in a From display name decode to?',
      options: [
        { id: 'a', text: 'Contoso Payroll', correct: true, explanation: 'Correct. The `B` indicates base64; the encoded text decodes to “Contoso Payroll”.' },
        { id: 'b', text: 'Nothing; it is an invalid header and must be discarded', correct: false, explanation: 'It is a valid RFC 2047 encoded word.' },
        { id: 'c', text: 'An email address in a different domain', correct: false, explanation: 'Encoded words carry display text, not the addr-spec. The decoded text here is a name.' },
        { id: 'd', text: 'A quoted-printable string that must be decoded with `=XX` rules', correct: false, explanation: 'Quoted-printable encoded words use `Q`; this one uses `B` (base64).' },
      ],
    },
    {
      id: 'soc-ch02-q2',
      question: 'In `multipart/alternative`, which part do most graphical clients display?',
      options: [
        { id: 'a', text: 'Always the first part', correct: false, explanation: 'Parts are ordered from least to most preferred; clients typically show the last one they support.' },
        { id: 'b', text: 'The last part the client is able to render, usually HTML', correct: true, explanation: 'Correct. RFC 2046 orders alternatives by increasing preference.' },
        { id: 'c', text: 'All parts concatenated', correct: false, explanation: 'That is closer to `multipart/mixed` behaviour; alternatives are mutually exclusive renderings.' },
        { id: 'd', text: 'Whichever part has a Content-Disposition of attachment', correct: false, explanation: 'Disposition is unrelated to choosing between alternatives.' },
      ],
    },
    {
      id: 'soc-ch02-q3',
      question: 'Why might a search of raw message source for a known malicious URL fail even though the URL is in the message?',
      options: [
        { id: 'a', text: 'Because URLs are always stored in the SMTP envelope', correct: false, explanation: 'URLs are in the body content, not the envelope.' },
        { id: 'b', text: 'Because the body may be base64 or quoted-printable encoded', correct: true, explanation: 'Correct. Transfer encodings transform the bytes; decode before searching.' },
        { id: 'c', text: 'Because RFC 5322 forbids URLs in message bodies', correct: false, explanation: 'There is no such prohibition.' },
        { id: 'd', text: 'Because MIME boundaries encrypt the content', correct: false, explanation: 'Boundaries only delimit parts; they do not encrypt anything.' },
      ],
    },
    {
      id: 'soc-ch02-q4',
      question: 'Which statement about display names is accurate?',
      options: [
        { id: 'a', text: 'DMARC verifies the display name against the From domain', correct: false, explanation: 'DMARC evaluates the domain in the address, not the display name.' },
        { id: 'b', text: 'Display names are limited to ASCII letters and cannot contain an @ sign', correct: false, explanation: 'Quoted display names can contain almost any text, including an address-like string.' },
        { id: 'c', text: 'The display name is chosen by the sender and is not authenticated by SPF, DKIM or DMARC', correct: true, explanation: 'Correct. This is why display-name impersonation remains effective.' },
        { id: 'd', text: 'Mail servers reject messages whose display name differs from the mailbox owner’s real name', correct: false, explanation: 'Servers have no knowledge of a real name and do not perform such checks.' },
      ],
    },
    {
      id: 'soc-ch02-q5',
      question: 'An attachment has `Content-Type: application/pdf` and `Content-Disposition: attachment; filename="remittance.pdf.html"`. What should you conclude?',
      options: [
        { id: 'a', text: 'It is a PDF, because the Content-Type says so', correct: false, explanation: 'The declared type is a sender claim; the client may decide based on the file name instead.' },
        { id: 'b', text: 'The metadata is inconsistent; record it as a finding and treat the file as potentially HTML', correct: true, explanation: 'Correct. Double extensions and type mismatches are classic attachment lures and must be examined safely.' },
        { id: 'c', text: 'It is safe because HTML files cannot be harmful', correct: false, explanation: 'HTML attachments are frequently used to host credential-harvesting forms locally.' },
        { id: 'd', text: 'The message is malformed and therefore cannot have been delivered', correct: false, explanation: 'The structure is valid MIME; only the metadata is deceptive.' },
      ],
    },
    {
      id: 'soc-ch02-q6',
      question: 'What does a line ending in `=` mean inside a quoted-printable encoded part?',
      options: [
        { id: 'a', text: 'A soft line break: the line continues on the next line without a real line break', correct: true, explanation: 'Correct. Soft breaks keep lines short for transport and are removed when decoding.' },
        { id: 'b', text: 'The end of the MIME part', correct: false, explanation: 'Parts end at the next boundary delimiter.' },
        { id: 'c', text: 'An encrypted segment follows', correct: false, explanation: 'Quoted-printable is an encoding, not encryption.' },
        { id: 'd', text: 'A literal equals sign that must be displayed', correct: false, explanation: 'A literal equals sign is encoded as `=3D`.' },
      ],
    },
  ],
  summaryPoints: [
    'Header fields can be folded and contain comments; always unfold and parse according to RFC 5322 before interpreting values.',
    'Display names are sender-controlled text and are not authenticated; judge the address, not the name.',
    'RFC 2047 encoded words and RFC 6532 UTF-8 headers must be decoded before searching or comparing.',
    'MIME bodies form a tree; multipart/alternative, mixed, related and message/rfc822 each have distinct investigative meaning.',
    'Transfer encodings can hide URLs and file names from naive searches.',
    'Inconsistencies between file names, declared types and alternative parts are findings, not verdicts.',
  ],
  references: [
    { title: 'RFC 5322 – Internet Message Format', url: 'https://www.rfc-editor.org/rfc/rfc5322.html', publisher: 'RFC Editor', note: 'Field syntax, addresses, dates and Message-ID.' },
    { title: 'RFC 2045 – MIME Part One: Format of Internet Message Bodies', url: 'https://www.rfc-editor.org/rfc/rfc2045.html', publisher: 'RFC Editor', note: 'MIME header fields and transfer encodings.' },
    { title: 'RFC 2046 – MIME Part Two: Media Types', url: 'https://www.rfc-editor.org/rfc/rfc2046.html', publisher: 'RFC Editor', note: 'Multipart and message media types, boundaries.' },
    { title: 'RFC 2047 – MIME Part Three: Message Header Extensions for Non-ASCII Text', url: 'https://www.rfc-editor.org/rfc/rfc2047.html', publisher: 'RFC Editor', note: 'Encoded words.' },
    { title: 'RFC 2183 – Communicating Presentation Information in Internet Messages: The Content-Disposition Header Field', url: 'https://www.rfc-editor.org/rfc/rfc2183.html', publisher: 'RFC Editor' },
    { title: 'MITRE ATT&CK T1566.001 – Phishing: Spearphishing Attachment', url: 'https://attack.mitre.org/techniques/T1566/001/', publisher: 'MITRE' },
  ],
  analyserLinks: [
    { label: 'Attachment structure', description: 'Inspect MIME parts and attachment metadata in a suspicious message.', section: 'overview', sampleId: 'suspicious-attachment' },
    { label: 'Malformed headers', description: 'See how the analyser reports structural anomalies and parsing warnings.', section: 'headers', sampleId: 'malformed-headers' },
  ],
}

export default chapter
