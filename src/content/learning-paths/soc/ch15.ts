import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch15',
  pathId: 'soc',
  number: 15,
  title: 'Advanced Phishing Techniques',
  summary: 'Recognise and investigate sophisticated phishing tradecraft – business email compromise and payment diversion, thread hijacking, abuse of legitimate cloud services, QR-code and callback phishing, HTML attachments, adversary-in-the-middle credential theft and consent phishing – from a defender’s perspective.',
  audience: 'SOC analysts who have mastered header and authentication analysis and now need to investigate phishing that passes those checks.',
  difficulty: 'advanced',
  estimatedMinutes: 40,
  introduction: [
    'The previous chapters equipped you to answer a precise question: *did this message really come from the domain it claims?* Modern phishing is increasingly designed so that the answer is “yes”. Attackers send from compromised accounts, from domains they own and authenticate properly, or through well-known cloud services whose reputation is excellent. Links point to legitimate file-sharing platforms; payloads hide in QR codes or in a phone number to call.',
    'This chapter surveys the techniques an experienced SOC analyst meets most often, explains *why* each one evades conventional controls, and – most importantly – identifies the evidence each leaves behind and the investigative questions that expose it. It is written strictly from a defender’s perspective: the aim is recognition, investigation and response, not construction.',
    'Throughout, ATT&CK mappings are offered as hypotheses to structure reporting. [T1566 Phishing](https://attack.mitre.org/techniques/T1566/) and its sub-techniques for attachments (T1566.001) and links (T1566.002) cover delivery; [T1589 Gather Victim Identity Information](https://attack.mitre.org/techniques/T1589/) covers the reconnaissance that targeted campaigns often imply.',
  ],
  objectives: [
    'Explain business email compromise and payment-diversion fraud, and the evidence that distinguishes a compromised account from an impersonation.',
    'Recognise thread hijacking, abuse of legitimate services and redirect chains.',
    'Describe QR-code and callback phishing and why link-centric controls miss them.',
    'Recognise HTML-attachment and adversary-in-the-middle credential phishing, and why MFA alone may not prevent account takeover.',
    'Plan an investigation and response that extends beyond the single reported message.',
  ],
  prerequisites: [
    'Path C chapter 14 (email spoofing and domain impersonation).',
    'Familiarity with URL structure (Path B URL chapters or equivalent).',
  ],
  sections: [
    {
      id: 'bec',
      title: 'Business email compromise and payment diversion',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: '**Business email compromise (BEC)** is fraud conducted through email that appears to come from a trusted business contact – an executive, a supplier, a solicitor, a payroll provider. Classic BEC contains no malicious link or attachment at all: the payload is a *request*. “Please update our bank details for the next invoice.” “Can you process this urgent transfer before the audit?” “I need gift cards for a client event, keep it quiet.” Because there is nothing for a sandbox or URL scanner to detonate, BEC depends heavily on human verification processes.',
        },
        {
          type: 'table',
          caption: 'BEC variants and the evidence that distinguishes them',
          headers: ['Variant', 'Sender identity', 'Key evidence'],
          rows: [
            ['Executive impersonation', 'Display name or free-mail address of an executive', 'Address does not belong to the organisation; Reply-To diversion; request bypasses normal approval'],
            ['Supplier impersonation', 'Lookalike of the supplier’s domain', 'Domain differs subtly; authentication passes for the lookalike; new bank details'],
            ['Vendor email compromise', 'The supplier’s genuine, compromised mailbox', 'Aligned DMARC pass; reply in a real thread; change of bank details; unusual timing or tone'],
            ['Payroll diversion', 'An employee’s name asking HR to change salary account', 'Free-mail or lookalike sender; request to change account before the pay run'],
          ],
        },
        {
          type: 'example',
          title: 'Supplier bank-detail change from a lookalike domain',
          text: 'The real supplier is `fabrikam.example`. This message authenticates perfectly – for a different domain – and attempts to move the conversation to a new address.',
          code: [
            'Authentication-Results: mx1.contoso.example;',
            '    spf=pass smtp.mailfrom=fabrikam-invoicing.example;',
            '    dkim=pass header.d=fabrikam-invoicing.example;',
            '    dmarc=pass header.from=fabrikam-invoicing.example',
            'From: "Fabrikam Accounts Receivable" <ar@fabrikam-invoicing.example>',
            'Reply-To: <ar.fabrikam@mailbox.example.net>',
            'Subject: RE: Invoice INV-20931 – updated remittance details',
            '',
            'Please note our bank has changed following an audit. All payments',
            'from today must go to the account in the attached letter.',
          ].join('\n'),
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'The control that matters',
          text: 'Payment-detail changes must be verified by contacting the supplier through contact details already on file – never using numbers, addresses or links in the requesting message. Your investigation should establish whether that process was followed and whether any payment has already been made, because recovering funds is time-critical.',
        },
      ],
    },
    {
      id: 'trusted-channels',
      title: 'Thread hijacking and abuse of legitimate services',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: '**Thread hijacking** uses a compromised mailbox to reply within an existing, genuine conversation. The recipient sees their own earlier messages quoted below, the subject line is familiar, and authentication passes. Hijacked threads often carry a link or attachment “as discussed”. Signals include a reply that does not follow logically from the previous message, a generic body (“Please see attached”), a reply long after the conversation went quiet, or a sender whose address is genuine but whose Reply-To or link destination is not.',
        },
        {
          type: 'paragraph',
          text: '**Abuse of legitimate services** sends the victim to infrastructure with an excellent reputation: document-sharing platforms, online form builders, note-taking sites, cloud storage, or e-signature services. Some campaigns even generate the email through the service itself, so it arrives from the provider’s own domains with valid authentication. The malicious part is the content hosted there, often a page that leads to a credential-harvesting site. Reputation-based URL filtering is weak against this because blocking the platform would block legitimate business.',
        },
        {
          type: 'list',
          items: [
            '**Redirect chains**: a link to a reputable domain that redirects (sometimes via several hops) to the true destination, including through open redirects on legitimate sites. The OWASP Unvalidated Redirects and Forwards Cheat Sheet describes the underlying weakness.',
            '**URL shorteners**: hide the final destination until expanded. Expand them using a safe, isolated service rather than by clicking.',
            '**Notification look-alikes**: messages imitating Microsoft 365, Google Workspace or document-sharing alerts, linking to a fake sign-in page.',
            '**Genuine notifications triggered by the attacker**: a real platform notification whose content (a shared file name, a comment) was written by the attacker.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Investigate the destination, not the domain',
          text: 'For links to well-known platforms, the question is what the specific shared item or page contains and who created it, not whether the platform is trustworthy. Record the full URL, query any sandbox or URL-analysis service your organisation approves, and report abusive content to the platform.',
        },
      ],
    },
    {
      id: 'evasive-delivery',
      title: 'QR codes, callbacks and HTML attachments',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Several techniques move the malicious step outside the reach of email link scanning.',
        },
        {
          type: 'table',
          caption: 'Evasive delivery techniques',
          headers: ['Technique', 'How it evades controls', 'What to look for'],
          rows: [
            ['QR-code phishing (“quishing”)', 'The URL is inside an image, so text-based link scanners may not see it; the victim scans with a personal phone outside corporate protection', 'An image or PDF with a QR code and an urgent instruction (MFA re-registration, parcel, parking fine). Decode the QR safely and analyse the URL as text'],
            ['Callback phishing (telephone-oriented)', 'No link or attachment – only a phone number to “cancel a subscription” or “dispute a charge”', 'Invoice or renewal notices for services the organisation does not use; phone numbers in the body or an attached PDF. The call leads to social engineering, often remote-access software installation'],
            ['HTML attachments', 'A local file opened in the browser can construct a credential-harvesting page or assemble a download within the browser, so the payload is never fetched from a URL that a gateway inspects', 'Unexpected `.html`/`.htm`/`.shtml` attachments, especially named like documents or voicemails; obfuscated script content'],
            ['Archives and disk images', 'Containers can hide inner file types from simple filters', 'Password-protected archives with the password in the body; `.iso`, `.img` or nested archives'],
          ],
        },
        {
          type: 'paragraph',
          text: 'In MailTrace, attachments are listed by name, declared content type and size, and the findings flag risky extensions and mismatches between the name and declared type. MailTrace does not open or execute attachments. If deeper analysis is required, hand the file to your organisation’s approved sandbox using its normal evidence-handling procedure. Map attachment-based delivery to [T1566.001 Spearphishing Attachment](https://attack.mitre.org/techniques/T1566/001/) and link-based delivery, including QR codes that encode a link, to [T1566.002 Spearphishing Link](https://attack.mitre.org/techniques/T1566/002/) – as hypotheses consistent with the evidence.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Do not scan suspicious QR codes with your own phone',
          text: 'Decode QR codes from a screenshot using an approved tool on an analysis workstation and treat the result as an untrusted URL. Scanning with a personal phone moves the investigation outside your controls and may open the page.',
        },
      ],
    },
    {
      id: 'identity-attacks',
      title: 'Adversary-in-the-middle and consent phishing',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'Traditional credential phishing captured a password. Where users have multi-factor authentication (MFA), campaigns increasingly use **adversary-in-the-middle (AiTM)** phishing pages that sit between the victim and the genuine sign-in service, relaying the sign-in in real time. The victim completes their normal MFA prompt, the real service issues a session, and the attacker captures the resulting session cookie. The attacker can then use the session without needing the password or the MFA factor again.',
        },
        {
          type: 'diagram',
          title: 'Adversary-in-the-middle credential phishing (conceptual)',
          description: 'How a relaying phishing page can capture an authenticated session despite MFA, and where defenders find evidence.',
          steps: [
            { label: 'Email lure', detail: 'Link (often via redirect or QR code) to a page imitating the organisation’s sign-in.' },
            { label: 'Relay page', detail: 'Proxies the real sign-in pages; the domain is not the identity provider’s.' },
            { label: 'Victim signs in and approves MFA', detail: 'The genuine identity provider sees a sign-in from the relay’s infrastructure.' },
            { label: 'Session captured', detail: 'The attacker obtains the session token issued after MFA.' },
            { label: 'Post-compromise activity', detail: 'New inbox rules, mailbox access from unfamiliar locations, outbound phishing or BEC from the account.' },
          ],
        },
        {
          type: 'paragraph',
          text: 'Phishing-resistant MFA methods that bind authentication to the genuine site’s origin, such as FIDO2 security keys and passkeys, are designed to defeat this relay because the authenticator will not respond for the wrong domain. Conditional access policies that require compliant devices also limit the value of a stolen session. For the analyst, the email is only the start: the decisive evidence is in identity-provider sign-in logs (unusual IP address, location, user agent or a sign-in immediately after the email was clicked) and mailbox audit logs.',
        },
        {
          type: 'paragraph',
          text: '**Consent phishing** (illicit consent grant) asks the user to grant a malicious cloud application permission to their data, using the genuine identity provider’s real consent screen. No password is stolen; the application receives tokens to read mail or files. The email typically links to a legitimate sign-in URL with an application identifier. Investigation involves reviewing recently consented applications and their permissions in the identity platform, and revoking grants where necessary.',
        },
        {
          type: 'callout',
          tone: 'standard',
          title: 'Scope the incident, not just the message',
          text: 'NIST SP 800-61r3 frames incident response within broader cyber-security risk management. For phishing, that means: identify all recipients of the campaign, determine who interacted (clicks, replies, credential entry, consent grants), contain affected accounts (revoke sessions and tokens, reset credentials, remove malicious rules), and feed indicators back into detection.',
        },
      ],
    },
    {
      id: 'workflow',
      title: 'An investigation workflow for authenticated phishing',
      level: 'core',
      blocks: [
        {
          type: 'list',
          ordered: true,
          items: [
            'Establish what authentication proves: which domain is accountable (from your trusted Authentication-Results), and whether it is genuine, a lookalike, free mail or a compromised account.',
            'Identify the payload type: request (BEC), link, QR code, phone number, attachment or consent request.',
            'For links and QR codes, extract the full URL as text, note redirects and shorteners, and analyse it with approved tools without visiting it from a normal browser.',
            'For attachments, record name, type, size and hash; hand off to an approved sandbox if needed.',
            'Search mail logs for the same sender, subject, URL or attachment hash to find every recipient.',
            'Check for interaction: proxy and DNS logs for visits, identity logs for sign-ins and consents, finance systems for payments.',
            'Contain: remove messages, block indicators, revoke sessions and consents, reset credentials, inform finance or affected suppliers through known channels.',
            'Report: document the technique classification, evidence with provenance, ATT&CK hypotheses and actions taken. Report the campaign externally where appropriate (for example to the national reporting service or the abused platform).',
          ],
        },
        {
          type: 'example',
          title: 'A concise case note',
          text: 'An example of how to record an authenticated phishing case clearly.',
          code: [
            'Classification : Credential phishing via abuse of legitimate service',
            'Sender         : notifications@share.fabrikam.example (genuine Fabrikam',
            '                 mailbox; DMARC pass; reported by mx1.contoso.example)',
            'Assessment     : Fabrikam account likely compromised (thread reply,',
            '                 generic body, link to document hosted on file-share)',
            'Payload        : https://files.example.com/s/Q7x... -> redirect ->',
            '                 https://login-contoso.example/ (sign-in imitation)',
            'Scope          : 14 recipients; 2 clicks; 1 sign-in from 203.0.113.77',
            'Containment    : Sessions revoked, password reset, inbox rule removed',
            'ATT&CK (hyp.)  : T1566.002 Spearphishing Link',
            'External       : Fabrikam security contact informed via known number',
          ].join('\n'),
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'Business email compromise (BEC)', definition: 'Fraud using impersonated or compromised business email, typically to divert payments or obtain sensitive data.', glossaryId: 'bec' },
    { term: 'Thread hijacking', definition: 'Replying within a genuine email conversation from a compromised mailbox to deliver a lure.' },
    { term: 'QR-code phishing', definition: 'Phishing in which the malicious URL is encoded in a QR code image.', glossaryId: 'quishing' },
    { term: 'Callback phishing', definition: 'Phishing that persuades the recipient to telephone the attacker, who then performs the social engineering.' },
    { term: 'Adversary-in-the-middle (AiTM)', definition: 'A phishing page that relays a real sign-in to capture the session issued after MFA.' },
    { term: 'Consent phishing', definition: 'Tricking a user into granting a malicious application permissions through a genuine consent screen.' },
    { term: 'Open redirect', definition: 'A legitimate site feature that forwards visitors to an arbitrary URL supplied in a parameter.', glossaryId: 'open-redirect' },
    { term: 'Phishing', definition: 'Fraudulent messages that try to trick recipients into revealing information, paying money or running malicious content.', glossaryId: 'phishing' },
  ],
  misconceptions: [
    {
      misconception: 'If a message passes SPF, DKIM and DMARC, it cannot be phishing.',
      correction: 'Compromised accounts, lookalike domains and legitimate cloud services all produce passing results. Authentication identifies the accountable domain, not the intent.',
    },
    {
      misconception: 'MFA makes credential phishing harmless.',
      correction: 'Adversary-in-the-middle pages can capture sessions issued after MFA, and consent phishing bypasses passwords entirely. Phishing-resistant MFA and conditional access reduce, but do not eliminate, the risk.',
    },
    {
      misconception: 'Messages without links or attachments are safe.',
      correction: 'BEC payment requests and callback phishing contain no technical payload at all; the request or phone number is the payload.',
    },
    {
      misconception: 'Links to well-known cloud platforms are safe.',
      correction: 'Attackers host lures on reputable platforms precisely because they are trusted. Analyse the specific item and any redirect.',
    },
  ],
  exercise: {
    title: 'Investigate a bank-detail change',
    scenario: 'Contoso’s accounts payable team received a reply in a genuine, month-old thread with Fabrikam about invoice INV-20931. The reply, from Fabrikam’s real address `ar@fabrikam.example`, says the bank account has changed and attaches a PDF letter. Contoso’s gateway recorded `dmarc=pass header.from=fabrikam.example`. A Reply-To field points to `ar-fabrikam@mailbox.example.net`. One team member replied asking for confirmation and received a quick, reassuring answer.',
    tasks: [
      'Classify the technique.',
      'Explain why authentication passes and what that implies.',
      'List the evidence that makes the message suspicious.',
      'Describe the immediate response steps.',
    ],
    solution: [
      'Vendor email compromise (BEC) with thread hijacking and Reply-To diversion; payment-diversion intent.',
      'The message was genuinely sent through Fabrikam’s infrastructure, which suggests the Fabrikam mailbox (or its mail system) is compromised. DMARC cannot detect this.',
      'Change of bank details; Reply-To on an unrelated mailbox provider, so the “confirmation” came from the attacker; resumption of an old thread; urgency.',
      'Halt any pending payment to the new account; verify with Fabrikam using contact details on file; notify Fabrikam’s security team through a known channel; search for similar messages to other Contoso staff; check whether any payment was already made and, if so, contact the bank immediately; record the case with T1566 as a hypothesis.',
    ],
    analyserLink: {
      label: 'Analyse a bank-change request',
      description: 'Review identity and findings for a payment-diversion message.',
      section: 'findings',
      sampleId: 'bec-bank-change',
    },
  },
  quiz: [
    {
      id: 'soc-ch15-q1',
      question: 'What is the “payload” of a classic BEC message?',
      options: [
        { id: 'a', text: 'A malicious macro', correct: false, explanation: 'Classic BEC usually has no malware.' },
        { id: 'b', text: 'A request, such as changing bank details or making a payment', correct: true, explanation: 'Correct. The fraud relies on the recipient acting on the request.' },
        { id: 'c', text: 'A forged DKIM signature', correct: false, explanation: 'BEC often passes authentication.' },
        { id: 'd', text: 'A QR code', correct: false, explanation: 'That is a different technique.' },
      ],
    },
    {
      id: 'soc-ch15-q2',
      question: 'Why can adversary-in-the-middle phishing succeed against users with conventional MFA?',
      options: [
        { id: 'a', text: 'It disables MFA on the account in advance', correct: false, explanation: 'It does not need to; the victim completes MFA.' },
        { id: 'b', text: 'It relays the real sign-in and captures the session issued after MFA', correct: true, explanation: 'Correct. The stolen session token can be reused.' },
        { id: 'c', text: 'It forges the From domain', correct: false, explanation: 'Sender forgery is unrelated to how the session is captured.' },
        { id: 'd', text: 'It breaks the encryption used by TLS', correct: false, explanation: 'The victim connects to the attacker’s site over its own valid TLS; nothing is decrypted.' },
      ],
    },
    {
      id: 'soc-ch15-q3',
      question: 'Which MFA approach is designed to resist relay phishing pages?',
      options: [
        { id: 'a', text: 'SMS one-time codes', correct: false, explanation: 'Codes can be typed into a relay page and forwarded.' },
        { id: 'b', text: 'Push approval prompts', correct: false, explanation: 'The victim can approve a prompt triggered through the relay.' },
        { id: 'c', text: 'FIDO2 security keys or passkeys bound to the site’s origin', correct: true, explanation: 'Correct. The authenticator refuses to respond for the wrong domain.' },
        { id: 'd', text: 'Security questions', correct: false, explanation: 'Answers can be relayed like passwords.' },
      ],
    },
    {
      id: 'soc-ch15-q4',
      question: 'An invoice email contains only a phone number to “cancel your renewal”. What technique is this?',
      options: [
        { id: 'a', text: 'Callback phishing', correct: true, explanation: 'Correct. The social engineering happens on the phone call.' },
        { id: 'b', text: 'Consent phishing', correct: false, explanation: 'Consent phishing uses an application permission request.' },
        { id: 'c', text: 'Thread hijacking', correct: false, explanation: 'Nothing suggests a reply within an existing thread.' },
        { id: 'd', text: 'Exact-domain spoofing', correct: false, explanation: 'The scenario says nothing about the From domain.' },
      ],
    },
    {
      id: 'soc-ch15-q5',
      question: 'What is the safest way to analyse a QR code in a reported message?',
      options: [
        { id: 'a', text: 'Scan it with your personal phone to see where it goes', correct: false, explanation: 'This may open the page on an unprotected device.' },
        { id: 'b', text: 'Decode it from an image with an approved tool and analyse the URL as untrusted text', correct: true, explanation: 'Correct. Treat the decoded URL like any suspicious link.' },
        { id: 'c', text: 'Ignore it, since QR codes cannot contain URLs', correct: false, explanation: 'QR codes frequently encode URLs.' },
        { id: 'd', text: 'Forward it to the user’s manager to check', correct: false, explanation: 'This spreads the lure and is not analysis.' },
      ],
    },
    {
      id: 'soc-ch15-q6',
      question: 'A user granted a suspicious application access to their mailbox via a genuine consent screen. What should containment include?',
      options: [
        { id: 'a', text: 'Only resetting the password', correct: false, explanation: 'The application’s tokens do not depend on the password.' },
        { id: 'b', text: 'Revoking the application’s consent and tokens and reviewing what it accessed', correct: true, explanation: 'Correct. The grant itself is the foothold.' },
        { id: 'c', text: 'Publishing a stricter DMARC policy', correct: false, explanation: 'DMARC is unrelated to application consent.' },
        { id: 'd', text: 'Nothing, because the consent screen was genuine', correct: false, explanation: 'A genuine screen can still be used to grant a malicious app.' },
      ],
    },
    {
      id: 'soc-ch15-q7',
      question: 'Which ATT&CK sub-technique best fits a phishing message whose lure is a link to a credential-harvesting page?',
      options: [
        { id: 'a', text: 'T1566.001 Spearphishing Attachment', correct: false, explanation: 'That fits attachment-based delivery.' },
        { id: 'b', text: 'T1566.002 Spearphishing Link', correct: true, explanation: 'Correct, presented as a hypothesis consistent with the evidence.' },
        { id: 'c', text: 'T1583.001 Acquire Infrastructure: Domains', correct: false, explanation: 'That describes domain acquisition, not the delivery itself.' },
        { id: 'd', text: 'T1589 Gather Victim Identity Information', correct: false, explanation: 'That describes reconnaissance.' },
      ],
    },
  ],
  summaryPoints: [
    'Advanced phishing is often fully authenticated; classification depends on identity, payload and behaviour.',
    'BEC uses requests rather than malware; out-of-band verification of payment changes is the key control.',
    'Thread hijacking and legitimate-service abuse exploit trust in genuine accounts and reputable platforms.',
    'QR codes, phone numbers and HTML attachments move the malicious step beyond link scanning.',
    'AiTM pages capture sessions after MFA; phishing-resistant MFA and identity-log analysis are essential.',
    'Investigate the campaign – recipients, interactions and accounts – not only the reported message.',
  ],
  references: [
    { title: 'Phishing (T1566)', url: 'https://attack.mitre.org/techniques/T1566/', publisher: 'MITRE ATT&CK', note: 'Includes sub-techniques T1566.001 and T1566.002.' },
    { title: 'Gather Victim Identity Information (T1589)', url: 'https://attack.mitre.org/techniques/T1589/', publisher: 'MITRE ATT&CK' },
    { title: 'Phishing attacks: defending your organisation', url: 'https://www.ncsc.gov.uk/guidance/phishing', publisher: 'UK National Cyber Security Centre' },
    { title: 'Recognize and Report Phishing', url: 'https://www.cisa.gov/secure-our-world/recognize-and-report-phishing', publisher: 'CISA' },
    { title: 'SP 800-61 Rev. 3 – Incident Response Recommendations and Considerations for Cybersecurity Risk Management', url: 'https://csrc.nist.gov/pubs/sp/800/61/r3/final', publisher: 'NIST' },
    { title: 'Unvalidated Redirects and Forwards Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html', publisher: 'OWASP' },
  ],
  analyserLinks: [
    { label: 'URL shortener lure', description: 'Inspect a shortened link and what it conceals.', section: 'urls', sampleId: 'url-shortener' },
    { label: 'Suspicious attachment', description: 'Review attachment metadata and findings without opening the file.', section: 'findings', sampleId: 'suspicious-attachment' },
    { label: 'Compromised sender', description: 'Examine a fully authenticated message from a compromised account.', section: 'authentication', sampleId: 'compromised-sender' },
  ],
}

export default chapter
