import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'soc-ch07',
  pathId: 'soc',
  number: 7,
  title: 'Reconstructing Email Routing Paths',
  summary: 'Turn a stack of Received fields into a documented, time-normalised route, test it for continuity and plausibility, and explain anomalies such as gaps, delays, forwarding and gateway bypass.',
  audience: 'SOC analysts and email forensics practitioners building evidence for incident reports.',
  difficulty: 'advanced',
  estimatedMinutes: 40,
  introduction: [
    'A single Received field tells you about one hop. A reconstructed route tells a story: where the message entered the internet mail system (as far as anyone recorded), which organisations handled it, how long each step took and where it crossed into your environment. That story is often the backbone of a phishing or BEC incident report.',
    'This chapter gives you a systematic method for reconstruction, shows how to compute and interpret delays, and catalogues the anomalies you will meet — together with their benign and malicious explanations. The emphasis is on documenting what the evidence supports and no more.',
  ],
  objectives: [
    'Apply a step-by-step method to reconstruct a route from Received fields.',
    'Normalise timestamps to UTC and calculate per-hop and total delays.',
    'Test the route for continuity between adjacent hops and identify discontinuities.',
    'Recognise the routing signatures of forwarding, mailing lists, security gateways and cloud platforms.',
    'Explain common anomalies (out-of-order timestamps, gaps, gateway bypass, missing trace data) with balanced interpretations.',
    'Document a route in a report without overstating its completeness.',
  ],
  prerequisites: [
    'Chapter 6 – Received Headers and SMTP Hops.',
    'Comfort with time-zone arithmetic and IP address classification.',
  ],
  sections: [
    {
      id: 'method',
      title: 'A reconstruction method',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Reconstruction is a disciplined version of reading Received fields from the bottom up. The method below is common practice among analysts; it is not defined in any standard, but every step is grounded in the trace semantics of RFC 5321.',
        },
        {
          type: 'diagram',
          title: 'Route reconstruction workflow',
          description: 'Eight steps from raw headers to a documented route.',
          steps: [
            { label: '1. Extract every Received field in order', detail: 'Unfold each field. Keep the original order and number them from the top (most recent) as they appear.' },
            { label: '2. Reverse the list', detail: 'Hop 1 is now the oldest (lowest) field, nearest the sender.' },
            { label: '3. Parse each hop', detail: 'From (EHLO name, rDNS, IP), by, with, id, for, timestamp.' },
            { label: '4. Normalise timestamps to UTC', detail: 'Apply each field’s own zone offset.' },
            { label: '5. Classify IPs and attribute each hop to an organisation', detail: 'Private/public; sender, intermediary, your organisation.' },
            { label: '6. Locate your trust boundary', detail: 'The hop in which your border server records the external connection.' },
            { label: '7. Test continuity and plausibility', detail: 'Does each by host connect to the next from host? Do times increase?' },
            { label: '8. Document the route with caveats', detail: 'State which hops are verified by your infrastructure and which are unverified claims.' },
          ],
        },
        {
          type: 'callout',
          tone: 'simplification',
          title: 'Educational model',
          text: 'The steps are presented linearly. In real cases you will loop back — for example, finding the trust boundary may change how you interpret an earlier hop. The aim is completeness and transparency, not a rigid order.',
        },
      ],
    },
    {
      id: 'worked-example',
      title: 'Worked example',
      level: 'core',
      blocks: [
        {
          type: 'example',
          title: 'Five Received fields from a delivered message',
          text: 'The fields are shown as they appear in the header section, top first. The recipient organisation is `contoso.example`, which uses a third-party security gateway (`filter.gateway-provider.example`) in front of its mailbox platform.',
          code: [
            '[R1] Received: from mbx-front.contoso.example (10.40.2.15) by mbx-store07.contoso.example',
            '        with LMTP id a1b2; Mon, 14 Dec 2026 10:22:31 +0000',
            '[R2] Received: from filter.gateway-provider.example (203.0.113.20) by mbx-front.contoso.example',
            '        with ESMTPS id 77QX; Mon, 14 Dec 2026 10:22:30 +0000',
            '[R3] Received: from mail.fabrikam.example (mail.fabrikam.example [198.51.100.12])',
            '        by filter.gateway-provider.example with ESMTPS id GP-4410; Mon, 14 Dec 2026 05:22:26 -0500',
            '[R4] Received: from submit.fabrikam.example (submit.fabrikam.example [10.1.0.8])',
            '        by mail.fabrikam.example with ESMTP id 3F9; Mon, 14 Dec 2026 11:22:24 +0100',
            '[R5] Received: from [192.168.50.21] (unknown [198.51.100.200])',
            '        by submit.fabrikam.example with ESMTPSA id 88aa; Mon, 14 Dec 2026 11:22:21 +0100',
          ].join('\n'),
        },
        {
          type: 'table',
          caption: 'The reconstructed route (oldest first), times in UTC',
          headers: ['Hop', 'From (claimed / observed)', 'By', 'With', 'Time (UTC)', 'Delta', 'Attributed to'],
          rows: [
            ['1 (R5)', '`[192.168.50.21]` / `198.51.100.200`', '`submit.fabrikam.example`', 'ESMTPSA', '10:22:21', '—', 'Sender (authenticated submission)'],
            ['2 (R4)', '`submit.fabrikam.example` / `10.1.0.8`', '`mail.fabrikam.example`', 'ESMTP', '10:22:24', '3 s', 'Sender (internal relay)'],
            ['3 (R3)', '`mail.fabrikam.example` / `198.51.100.12`', '`filter.gateway-provider.example`', 'ESMTPS', '10:22:26', '2 s', 'Recipient’s gateway — **trust boundary**'],
            ['4 (R2)', '`filter.gateway-provider.example` / `203.0.113.20`', '`mbx-front.contoso.example`', 'ESMTPS', '10:22:30', '4 s', 'Recipient (gateway to mailbox platform)'],
            ['5 (R1)', '`mbx-front.contoso.example` / `10.40.2.15`', '`mbx-store07.contoso.example`', 'LMTP', '10:22:31', '1 s', 'Recipient (internal delivery)'],
          ],
        },
        {
          type: 'paragraph',
          text: 'Observations: timestamps increase monotonically once converted to UTC (`05:22:26 -0500` and `11:22:24 +0100` are both just after 10:22 UTC). Each `by` host appears as the `from` host of the next hop, so the route is continuous. The trust boundary is hop 3, where the organisation’s contracted gateway recorded the connection from `198.51.100.12`. Hop 1 shows the author’s device behind a home router (`192.168.50.21`) with a public address `198.51.100.200`, authenticated by `ESMTPSA`; this is valuable context but sits below the boundary, so it remains the sender’s claim. An aligned DKIM pass for fabrikam.example would show that the domain took responsibility for the message and make the claim more plausible, but it would not verify individual Received fields, which signers normally do not sign.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Hosted gateways extend your boundary',
          text: 'In this example the trust boundary is on a third-party host, because the organisation contracted that provider to receive its mail. Your boundary includes every system you have chosen to trust, not just servers you physically own. Chapter 8 discusses how to define it.',
        },
      ],
    },
    {
      id: 'timing',
      title: 'Timing analysis',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Delays between hops are normally seconds. Longer delays are common enough that you need to know their typical causes before treating them as suspicious.',
        },
        {
          type: 'table',
          caption: 'Delay patterns and explanations',
          headers: ['Pattern', 'Benign explanations', 'Possibly significant when…'],
          rows: [
            ['Minutes to hours between two hops', 'Greylisting (deliberate 4xx then retry), receiver throttling, queue backlog, sandbox detonation in a gateway', 'Concentrated at a sender-side hop you cannot verify'],
            ['Negative delta (time goes backwards)', 'Clock skew between servers, wrong time-zone offset on one server', 'Large, or affecting only hops below the boundary in a way that supports a fabricated story'],
            ['`Date:` long before first Received', 'Draft saved and sent later, scheduled send, offline client, retries', 'Message claims urgency yet was composed days earlier; mass campaign with recycled template'],
            ['`Date:` after the boundary Received', 'Misconfigured client clock', 'Combined with other anomalies; sender-chosen Date manipulates sort order in the inbox'],
            ['Identical timestamps on all sender-side hops', 'Very fast internal processing', 'Pattern suggests a template that generated fields rather than real servers'],
          ],
        },
        {
          type: 'paragraph',
          text: 'Always calculate deltas from UTC-normalised times and allow a margin for clock error (a few seconds to a minute is common between independent organisations). Report delays factually: “a 47-minute delay occurred between hop 2 and hop 3; greylisting by the recipient gateway would explain this pattern” is more useful than “suspicious delay”.',
        },
      ],
    },
    {
      id: 'route-signatures',
      title: 'Recognising routing signatures',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'Certain kinds of mail flow leave characteristic shapes in the route. Recognising them explains many authentication results before you even reach the authentication chapters.',
        },
        {
          type: 'list',
          items: [
            '**Direct delivery.** Sender’s submission server → sender’s outbound MTA → your MX → internal hops. The classic shape.',
            '**Hosted security gateway (inbound).** An external provider’s host appears as the `by` of the boundary hop and the `from` of your first internal hop. Your mailbox platform then sees the gateway’s IP, not the sender’s, which is why such platforms need special configuration to evaluate SPF correctly.',
            '**Outbound gateway at the sender.** The sender’s mail passes through their own filtering provider before reaching you. SPF must authorise that provider’s IPs.',
            '**Forwarding.** The route shows delivery to an intermediate domain, then a new transmission from that domain to you. The intermediary’s IP is not in the original sender’s SPF record, so SPF often fails while DKIM may survive (chapter 13).',
            '**Mailing lists.** Similar to forwarding but with list headers and often a rewritten envelope sender and modified content.',
            '**Internal-only messages.** Both sender and recipient are in your organisation; there may be no external hop at all, and the route consists only of internal hosts.',
          ],
        },
        {
          type: 'example',
          title: 'Forwarding signature in a route (oldest first)',
          text: 'A message from `fabrikam.example` was sent to a user’s old address at `alumni.example`, which forwards to their current mailbox at `contoso.example`. The boundary hop shows the forwarder’s IP, not Fabrikam’s.',
          code: [
            'Hop 1  from submit.fabrikam.example  by mail.fabrikam.example        (sender)',
            'Hop 2  from mail.fabrikam.example [198.51.100.12]  by mx.alumni.example  (forwarder receives)',
            'Hop 3  from mx.alumni.example  by fwd.alumni.example                 (forwarder internal)',
            'Hop 4  from fwd.alumni.example [203.0.113.88]  by mx1.contoso.example  (trust boundary)',
            'Hop 5  from mx1.contoso.example  by mbx.contoso.example              (internal delivery)',
          ].join('\n'),
        },
      ],
    },
    {
      id: 'anomalies',
      title: 'Anomalies and how to report them',
      level: 'core',
      blocks: [
        {
          type: 'table',
          caption: 'Routing anomalies with balanced interpretations',
          headers: ['Anomaly', 'Possible benign cause', 'Possible malicious cause', 'Next step'],
          rows: [
            ['Discontinuity (by ≠ next from)', 'Load balancer, alias names, hop not recorded', 'Fabricated fields inserted below a real hop', 'Check whether the break is above or below your boundary'],
            ['No Received fields at all', 'Message injected directly into a mailbox via API, or exported without trace data', 'Evidence copy stripped or altered', 'Obtain the original from the server; check mailbox audit logs'],
            ['Boundary hop not from your MX/gateway', 'Direct delivery path permitted by configuration', 'Sender bypassed your gateway by connecting directly to the mailbox platform', 'Compare with your MX records and connector configuration'],
            ['Very long sender-side chain', 'Large provider with many internal hops', 'Padding with fake hops to suggest a legitimate origin', 'Focus on the boundary hop and authentication results'],
            ['Hops naming the impersonated brand', 'Genuine mail from that brand', 'Fabricated hops to lend credibility', 'Check DMARC for the brand’s domain in your own Authentication-Results'],
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Gateway bypass is a configuration finding',
          text: 'If inbound messages arrive at your mailbox platform without passing through your filtering gateway, every message on that path has skipped a control. Report it to the email administrators as well as recording it for the individual case.',
        },
      ],
    },
    {
      id: 'documenting-route',
      title: 'Documenting the route',
      level: 'core',
      blocks: [
        {
          type: 'paragraph',
          text: 'A good route description in an incident report has four parts: the table of hops with UTC times; a statement identifying the trust boundary and the connecting IP; a list of anomalies with interpretations; and an explicit limitation statement. For example:',
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Example report wording',
          text: 'The message entered our environment at 10:22:26 UTC when our gateway `filter.gateway-provider.example` accepted a TLS connection from `198.51.100.12` (EHLO `mail.fabrikam.example`). Two earlier hops are recorded in fields written by systems outside our control; they are consistent with authenticated submission at fabrikam.example but have not been independently verified. The recorded route is not necessarily the complete path.',
        },
      ],
    },
    {
      id: 'advanced-correlation',
      title: 'Advanced: correlating routes with logs and other messages',
      level: 'advanced',
      blocks: [
        {
          type: 'paragraph',
          text: 'Headers are one source; logs are another. With access to gateway and mailbox logs, you can verify the boundary hop independently: search by queue ID, Message-ID, connecting IP and time window. A boundary hop that appears in the header but not in your logs is a serious discrepancy — either the evidence copy has been altered or the hop was written by something other than your gateway.',
        },
        {
          type: 'list',
          items: [
            '**Campaign clustering.** Messages in the same campaign often share the boundary IP, EHLO name, sender-side hop patterns and Message-ID format. Group by these attributes in your SIEM to scope the campaign.',
            '**Compromised-account detection.** For internal or partner accounts, compare the submission hop’s client IP and protocol (webmail versus client) with the account’s normal sign-in history from your identity provider.',
            '**Time reconciliation.** Where your systems record times with sub-second precision, use them to reconcile header times and quantify clock skew.',
            '**Cloud provider ranges.** Boundary IPs in large cloud ranges are shared by many tenants. Reputation lookups on such IPs have limited value; the sending domain and authentication carry more weight.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Correlation does not change the basic rule: values that originated outside your boundary remain claims, however consistent they look. Consistency raises confidence; it does not create verification.',
        },
      ],
    },
  ],
  keyTerms: [
    { term: 'Recorded route', definition: 'The sequence of hops reconstructed from Received fields; not necessarily the complete physical path.' },
    { term: 'Trust boundary', definition: 'The hop at which the message entered infrastructure you trust; fields above it are evidence, below it are claims.', glossaryId: 'trust-boundary' },
    { term: 'Greylisting', definition: 'A technique where a receiver temporarily rejects mail from unknown senders, expecting legitimate servers to retry.' },
    { term: 'Clock skew', definition: 'Differences between the clocks of independent servers, which distort calculated delays.' },
    { term: 'Received header', definition: 'Trace field recording one hop.', glossaryId: 'received-header' },
    { term: 'Indicator of compromise (IOC)', definition: 'An observable such as an IP address, domain or hash associated with malicious activity.', glossaryId: 'ioc' },
  ],
  misconceptions: [
    {
      misconception: 'Any delay over a few minutes indicates malicious activity.',
      correction: 'Greylisting, sandboxing, throttling and retries routinely cause long delays. Interpret delays in context and report them factually.',
    },
    {
      misconception: 'A continuous, well-formed route proves the message is genuine.',
      correction: 'Attackers using their own or compromised infrastructure produce perfectly continuous routes. Continuity tests consistency, not legitimacy.',
    },
    {
      misconception: 'The route reconstructed from headers is the complete path the message took.',
      correction: 'Only mail-layer hops that chose to record themselves appear, and hops below your boundary may be fabricated or omitted.',
    },
    {
      misconception: 'Times can be compared directly as written in the headers.',
      correction: 'Each server may use a different zone offset. Normalise to UTC first.',
    },
  ],
  exercise: {
    title: 'Reconstruct and report a forwarded message’s route',
    scenario: 'A user reports that a legitimate-looking message from a partner was flagged with an SPF failure. You suspect forwarding.',
    tasks: [
      'Open the forwarded-spf sample in the Routing view.',
      'Build a hop table (oldest first) with UTC times and deltas.',
      'Identify the trust boundary and the connecting IP.',
      'Identify which hop represents the forwarder and explain why SPF failed.',
      'Write a four-part route description suitable for a ticket, including a limitation statement.',
    ],
    solution: [
      'The hop table should show the original sender’s hops, then delivery to the forwarding domain, then a new transmission from the forwarder to your border.',
      'The trust boundary is the hop recorded by your border server; its connecting IP belongs to the forwarder, not the original sender.',
      'SPF evaluated the envelope sender’s domain against the forwarder’s IP, which the original domain never authorised — a classic forwarding failure rather than evidence of spoofing.',
      'Your description should state that the original sender’s hops are unverified claims (a surviving DKIM signature can support the originating domain but does not verify individual hops), and that the recorded route is not necessarily complete.',
      'Recommend checking DKIM and DMARC results (and ARC, if present) before deciding whether the message is legitimate.',
    ],
    analyserLink: {
      label: 'Open the forwarded SPF sample',
      description: 'Reconstruct a route that passes through a forwarding domain.',
      section: 'routing',
      sampleId: 'forwarded-spf',
    },
  },
  quiz: [
    {
      id: 'soc-ch07-q1',
      question: 'Two hops show `05:22:26 -0500` and `11:22:24 +0100`. Which is earlier in UTC?',
      options: [
        { id: 'a', text: '`11:22:24 +0100`, which is 10:22:24 UTC', correct: true, explanation: 'Correct. 05:22:26 -0500 is 10:22:26 UTC, two seconds later.' },
        { id: 'b', text: '`05:22:26 -0500`, because 05 is earlier than 11', correct: false, explanation: 'You must apply the offsets before comparing.' },
        { id: 'c', text: 'They are identical', correct: false, explanation: 'They differ by two seconds once normalised.' },
        { id: 'd', text: 'They cannot be compared because they use different zones', correct: false, explanation: 'Converting both to UTC makes them directly comparable.' },
      ],
    },
    {
      id: 'soc-ch07-q2',
      question: 'Where is the trust boundary in a typical inbound route?',
      options: [
        { id: 'a', text: 'At the lowest Received field', correct: false, explanation: 'The lowest field is usually written by the sender’s systems.' },
        { id: 'b', text: 'At the hop in which your border server or contracted gateway records the external connection', correct: true, explanation: 'Correct. Fields from that hop upwards were written by infrastructure you trust.' },
        { id: 'c', text: 'At the topmost Received field', correct: false, explanation: 'The top field is the final internal hop, well inside your boundary.' },
        { id: 'd', text: 'At whichever hop uses TLS', correct: false, explanation: 'TLS usage does not define trust.' },
      ],
    },
    {
      id: 'soc-ch07-q3',
      question: 'A 40-minute delay appears between the sender’s outbound MTA and your gateway. What is the best first interpretation?',
      options: [
        { id: 'a', text: 'Evidence of an attack, to be escalated immediately', correct: false, explanation: 'Delays alone are weak evidence and usually benign.' },
        { id: 'b', text: 'Possibly greylisting, throttling or retries; record it and check your gateway logs for temporary rejections', correct: true, explanation: 'Correct. Look for 4xx deferrals for that sender before drawing conclusions.' },
        { id: 'c', text: 'Proof that the Date header was forged', correct: false, explanation: 'The delay is between two Received fields and says nothing about Date.' },
        { id: 'd', text: 'An indication that the message was forwarded', correct: false, explanation: 'Forwarding is identified by an intermediate domain in the route, not by delay.' },
      ],
    },
    {
      id: 'soc-ch07-q4',
      question: 'Why does forwarding commonly cause SPF to fail at the final recipient?',
      options: [
        { id: 'a', text: 'Forwarders always remove DKIM signatures', correct: false, explanation: 'Many forwarders leave DKIM intact; this is not why SPF fails.' },
        { id: 'b', text: 'The final recipient sees the forwarder’s IP, which the original envelope sender’s SPF record does not authorise', correct: true, explanation: 'Correct. SPF checks the connecting IP against the envelope domain.' },
        { id: 'c', text: 'Forwarding changes the From domain', correct: false, explanation: 'Simple forwarding usually leaves From unchanged.' },
        { id: 'd', text: 'SPF cannot be evaluated over TLS', correct: false, explanation: 'TLS has no bearing on SPF.' },
      ],
    },
    {
      id: 'soc-ch07-q5',
      question: 'The boundary hop shows the message arriving at your mailbox platform directly from an external IP, not via your filtering gateway. What does this suggest?',
      options: [
        { id: 'a', text: 'Normal behaviour that needs no action', correct: false, explanation: 'If your design routes all inbound mail through the gateway, this indicates a gap.' },
        { id: 'b', text: 'A possible gateway bypass; compare with MX and connector configuration and report it', correct: true, explanation: 'Correct. Messages on such a path skip your filtering controls.' },
        { id: 'c', text: 'The sender’s SPF record is misconfigured', correct: false, explanation: 'SPF concerns the sender’s authorisation, not your inbound path.' },
        { id: 'd', text: 'The message must be internal', correct: false, explanation: 'An external connecting IP indicates an external source.' },
      ],
    },
    {
      id: 'soc-ch07-q6',
      question: 'Which wording is most appropriate for a report?',
      options: [
        { id: 'a', text: '“The headers prove the attacker is located in the country of IP 198.51.100.12.”', correct: false, explanation: 'IP geolocation is an estimate and does not identify a person or location reliably.' },
        { id: 'b', text: '“The message travelled exactly the path listed in the Received fields.”', correct: false, explanation: 'The recorded route is not necessarily complete and lower hops are unverified.' },
        { id: 'c', text: '“Our gateway accepted the message from 198.51.100.12; earlier hops are recorded by external systems and are unverified.”', correct: true, explanation: 'Correct. It distinguishes verified facts from claims.' },
        { id: 'd', text: '“The route is continuous, therefore the message is legitimate.”', correct: false, explanation: 'Continuity indicates consistency, not legitimacy.' },
      ],
    },
  ],
  summaryPoints: [
    'Reconstruct routes methodically: extract, reverse, parse, normalise to UTC, classify, locate the boundary, test continuity, document.',
    'The trust boundary includes contracted gateways; hops below it are claims.',
    'Delays and backwards timestamps usually have benign causes; report them factually.',
    'Forwarding, lists and hosted gateways leave recognisable route shapes that explain authentication results.',
    'Gateway bypass and missing trace data are configuration or evidence-integrity findings.',
    'Always state that the recorded route is not necessarily the complete path.',
  ],
  references: [
    { title: 'RFC 5321 – Simple Mail Transfer Protocol (trace information and retry behaviour)', url: 'https://www.rfc-editor.org/rfc/rfc5321.html', publisher: 'RFC Editor' },
    { title: 'RFC 5598 – Internet Mail Architecture', url: 'https://www.rfc-editor.org/rfc/rfc5598.html', publisher: 'RFC Editor', note: 'Administrative domains, mediators such as forwarders and lists.' },
    { title: 'RFC 7208 – Sender Policy Framework (SPF)', url: 'https://www.rfc-editor.org/rfc/rfc7208.html', publisher: 'RFC Editor', note: 'Section on forwarding and its effect on SPF.' },
    { title: 'NIST SP 800-61 Rev. 3 – Incident Response Recommendations and Considerations for Cybersecurity Risk Management', url: 'https://csrc.nist.gov/pubs/sp/800/61/r3/final', publisher: 'NIST' },
  ],
  analyserLinks: [
    { label: 'Multi-hop route', description: 'Practise reconstruction on a message with several internal and external hops.', section: 'routing', sampleId: 'multi-hop-routing' },
    { label: 'Forwarded message route', description: 'See the routing signature of forwarding and its effect on SPF.', section: 'routing', sampleId: 'forwarded-spf' },
    { label: 'Incomplete headers', description: 'Observe how missing trace data limits reconstruction.', section: 'routing', sampleId: 'incomplete-headers' },
  ],
}

export default chapter
