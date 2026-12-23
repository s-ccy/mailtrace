import type { Chapter } from '../../types'

const chapter: Chapter = {
  id: 'foundations-ch03',
  pathId: 'foundations',
  number: 3,
  title: 'Networking Fundamentals',
  summary: 'How data moves between computers: packets, layered models, encapsulation, switches and routers, NAT, firewalls, and why it matters when investigating email.',
  audience: 'Beginners and aspiring cybersecurity learners. No previous networking knowledge is required.',
  difficulty: 'beginner',
  estimatedMinutes: 30,
  introduction: [
    'Every email, web page and video call is ultimately a stream of small pieces of data moving between computers. To investigate an attack, you need a working mental model of how that movement happens: who talks to whom, which devices are in the middle, and what each one can see or change.',
    'This chapter introduces that model. It covers networks and the internet, packets, the layered models (TCP/IP and OSI) used to describe network communication, encapsulation, and the roles of switches, routers, firewalls and network address translation.',
    'It finishes by connecting these ideas to email. When you later read a `Received` header that says one server handed a message to another, you will know what kind of conversation that represents and why the IP address recorded there is significant.',
  ],
  objectives: [
    'Explain what a network, the internet and a packet are.',
    'Describe the four layers of the TCP/IP model and relate them to the seven-layer OSI model.',
    'Explain encapsulation and what each layer adds to data.',
    'Distinguish the roles of switches, routers, firewalls and NAT devices.',
    'Distinguish MAC addresses from IP addresses and local delivery from routed delivery.',
    'Explain why network-level evidence in email headers must be interpreted carefully.',
  ],
  prerequisites: [
    'Chapters 1 and 2 of this path, or equivalent understanding of basic security concepts.',
    'Familiarity with using the internet as an ordinary user.',
  ],
  sections: [
    {
      id: 'networks-and-internet',
      title: 'Networks, the internet and packets',
      level: 'core',
      blocks: [
        { type: 'paragraph', text: 'A **network** is two or more devices connected so that they can exchange data. A home Wi-Fi network, an office network and a data-centre network are all examples. A **local area network (LAN)** covers a limited area such as a building; a **wide area network (WAN)** links sites over larger distances.' },
        { type: 'paragraph', text: 'The **internet** is a network of networks: tens of thousands of independently operated networks — internet service providers, cloud providers, universities, businesses — that agree to exchange traffic using common protocols. No single organisation runs it. Each large network is called an **autonomous system** and announces which address ranges it can reach using the Border Gateway Protocol (BGP).' },
        { type: 'paragraph', text: 'Data does not flow across the internet as one continuous stream. It is broken into **packets**: small units, each with a header containing addressing and control information and a payload containing a piece of the data. Packets are forwarded independently and may take different routes; the receiving computer reassembles them. This design, called **packet switching**, lets many conversations share the same links efficiently and lets traffic route around failures.' },
        { type: 'callout', tone: 'simplification', title: 'Packets, frames and segments', text: 'Strictly, the unit of data has different names at different layers: *frames* on a local link, *packets* (or datagrams) at the internet layer, *segments* in TCP. In everyday speech “packet” is used for all of them, and this chapter does the same except where the distinction matters.' },
      ],
    },
    {
      id: 'protocols-and-layers',
      title: 'Protocols and layered models',
      level: 'core',
      blocks: [
        { type: 'paragraph', text: 'A **protocol** is an agreed set of rules for communication: what messages look like, in what order they are sent and what each one means. Internet protocols are mostly published as **RFCs** (Requests for Comments) by the RFC Editor on behalf of the Internet Engineering Task Force (IETF) and others.' },
        { type: 'paragraph', text: 'Networking is organised into **layers**. Each layer solves one problem and relies on the layer beneath it, so that, for example, an email program does not need to know whether the data travels over Wi-Fi, fibre or a mobile network. Two layered models are commonly taught.' },
        { type: 'table', caption: 'The TCP/IP model compared with the OSI reference model', headers: ['TCP/IP layer', 'Approximate OSI layers', 'Job', 'Examples'], rows: [
          ['Application', '7 Application, 6 Presentation, 5 Session', 'Services that users and programs need', 'SMTP, IMAP, HTTP, DNS, TLS (sits between transport and application)'],
          ['Transport', '4 Transport', 'End-to-end delivery between programs, identified by port numbers', 'TCP, UDP, QUIC'],
          ['Internet', '3 Network', 'Addressing and routing packets across networks', 'IPv4, IPv6, ICMP'],
          ['Link', '2 Data link, 1 Physical', 'Moving frames across a single local link', 'Ethernet, Wi-Fi'],
        ] },
        { type: 'paragraph', text: 'The **TCP/IP model** reflects how the internet protocols were actually designed; RFC 1122 describes the requirements for internet hosts in terms of link, internet, transport and application layers. The **OSI model** is a seven-layer reference model that is useful for teaching and for vocabulary — people talk about “layer 2 switches” and “layer 7 firewalls” — even though real protocols do not map perfectly onto it.' },
        { type: 'callout', tone: 'tip', title: 'Where does TLS fit?', text: 'TLS runs on top of TCP and beneath application protocols such as HTTP and SMTP. It does not fit neatly into either model. Do not worry about the exact layer number; focus on what it does.' },
      ],
    },
    {
      id: 'encapsulation',
      title: 'Encapsulation: wrapping data in headers',
      level: 'core',
      blocks: [
        { type: 'paragraph', text: 'As data moves down the layers on the sending computer, each layer adds its own header (and sometimes a trailer). This is **encapsulation**. On the receiving computer each layer removes and reads its header and passes the rest upwards. Devices in the middle typically look only at the headers relevant to their job.' },
        { type: 'diagram', title: 'Encapsulation when a mail server sends a message', description: 'Each layer wraps the data from the layer above with its own header. The receiver unwraps in reverse order.', steps: [
          { label: 'Application data', detail: 'An SMTP command such as `MAIL FROM:<billing@fabrikam.example>` or a chunk of the message.' },
          { label: 'Transport (TCP) header added', detail: 'Source and destination port numbers (for example destination port 25), sequence numbers for reliable delivery.' },
          { label: 'Internet (IP) header added', detail: 'Source and destination IP addresses, such as 198.51.100.25 to 203.0.113.10, and a hop limit.' },
          { label: 'Link (Ethernet or Wi-Fi) header added', detail: 'MAC addresses of the sender and the next device on this local link (often a router).' },
          { label: 'Transmitted as signals', detail: 'Electrical, optical or radio signals carry the frame to the next device.' },
        ] },
        { type: 'paragraph', text: 'An important consequence is that the IP header carries addresses for the *whole journey*, while the link header carries addresses only for the *current hop*. At every router the link header is replaced, but the source and destination IP addresses normally stay the same (unless NAT rewrites them, discussed below).' },
      ],
    },
    {
      id: 'devices',
      title: 'Switches, routers, firewalls and NAT',
      level: 'core',
      blocks: [
        { type: 'list', items: [
          '**Network interface**: the hardware (and its driver) that connects a device to a network. Each Ethernet or Wi-Fi interface has a **MAC address**, a link-layer identifier used for delivery on the local network.',
          '**Switch**: connects devices within a LAN and forwards frames based on MAC addresses. It does not normally look at IP addresses.',
          '**Router**: connects different networks and forwards packets based on destination IP address, consulting a routing table to choose the next hop. Your home router is your gateway to your provider’s network.',
          '**Firewall**: enforces rules about which traffic is allowed, for example permitting inbound connections to port 25 only on the mail gateway. Modern firewalls may inspect application content as well as addresses and ports.',
          '**NAT (network address translation)**: rewrites addresses as packets pass, most often so that many devices with private addresses can share one public address. NAT is common in homes, offices and mobile networks.',
          '**Proxy**: an intermediary that makes requests on behalf of clients, terminating one connection and opening another. Web proxies and email gateways both behave this way.',
        ] },
        { type: 'callout', tone: 'warning', title: 'Investigation impact of NAT and proxies', text: 'Because of NAT and proxies, the IP address you see in a log or header may belong to a shared gateway, a mobile carrier or a cloud service rather than to the individual device that originated the activity. One public address may represent thousands of users.' },
      ],
    },
    {
      id: 'local-vs-routed',
      title: 'Local delivery versus routed delivery',
      level: 'core',
      blocks: [
        { type: 'paragraph', text: 'When a computer wants to send a packet, it first checks whether the destination IP address is on its own local network (using its address and subnet mask, covered in Chapter 4). If it is, the computer finds the destination’s MAC address (using ARP for IPv4 or Neighbor Discovery for IPv6) and delivers the frame directly. If it is not, the computer sends the frame to its **default gateway** — a router — which forwards it onwards.' },
        { type: 'paragraph', text: 'Across the internet, a packet typically passes through many routers. Each one decrements a hop counter (TTL in IPv4, hop limit in IPv6) so that packets caught in a loop eventually expire. Tools such as `traceroute` exploit this behaviour to list routers along a path, though the results show only one possible path at one moment, and some routers do not respond.' },
        { type: 'example', title: 'A traceroute-style view (synthetic)', text: 'A simplified, fictional trace from an office network to a mail server. Private addresses appear inside the office, then the provider’s and destination’s public ranges. The asterisks show a router that did not respond — absence of a reply is not absence of a router.', code: ' 1  192.168.10.1      1.2 ms   (office router, private address)\n 2  198.51.100.1      6.8 ms   (provider edge)\n 3  198.51.100.65     9.1 ms\n 4  * * *                       (no reply)\n 5  203.0.113.1      18.4 ms   (destination network edge)\n 6  203.0.113.10     19.0 ms   (mx1.contoso.example)' },
      ],
    },
    {
      id: 'client-server',
      title: 'Clients, servers and connections',
      level: 'core',
      blocks: [
        { type: 'paragraph', text: 'Most internet services follow the **client–server** pattern. A **server** listens for connections on a known port; a **client** connects to it and makes requests. The same computer can be both: a mail server is a server when it receives mail and a client when it forwards mail to the next server.' },
        { type: 'paragraph', text: 'This client/server switching is the key to reading email headers. Each mail server that accepts a message from a previous system is normally expected to record that it received it — including, typically, the name and IP address of the connecting client — in a `Received` header. Reading those headers from the bottom up gives a sequence of handovers. Chapter 7 explains how this works in SMTP, and Path C covers it in forensic depth.' },
        { type: 'example', title: 'A Received header records a network handover', text: 'In this fictional header, the server `mx1.contoso.example` records that it accepted a connection from a client that introduced itself as `mail.fabrikam.example`, and whose IP address, as seen by the receiving server, was 198.51.100.25. The address in square brackets was observed from the connection; the name the client gave is a claim.', code: 'Received: from mail.fabrikam.example (mail.fabrikam.example [198.51.100.25])\n        by mx1.contoso.example with ESMTPS id 4QxYz12345\n        for <finance@contoso.example>; Mon, 14 Dec 2026 09:30:12 +0000' },
      ],
    },
    {
      id: 'security-view',
      title: 'A security view of the network',
      level: 'core',
      blocks: [
        { type: 'paragraph', text: 'From a security perspective, each layer brings its own threats and controls:' },
        { type: 'table', caption: 'Threats and controls by layer (simplified)', headers: ['Layer', 'Example threats', 'Example controls'], rows: [
          ['Link', 'Rogue Wi-Fi access points, ARP spoofing on a local network', 'WPA3, network access control, switch port security'],
          ['Internet', 'IP address spoofing, route hijacking', 'Ingress filtering, RPKI route validation'],
          ['Transport', 'Port scanning, connection floods', 'Firewalls, rate limiting'],
          ['Application', 'Phishing emails, malicious websites, credential theft', 'Email authentication, filtering, MFA, user awareness'],
        ] },
        { type: 'paragraph', text: 'One important principle: **an IP address seen on a completed TCP connection is much harder to fake than one merely written in a message.** Completing TCP’s handshake (Chapter 6) requires two-way communication, so the connecting address generally must be able to receive replies. By contrast, any text inside an email — including headers added before it reached your systems — can be written by whoever created it. This distinction underpins the idea of a *trust boundary* in email forensics.' },
      ],
    },
    {
      id: 'advanced-routing',
      title: 'Going deeper: autonomous systems, BGP and anycast',
      level: 'advanced',
      blocks: [
        { type: 'paragraph', text: 'Routing between autonomous systems uses BGP. Each network announces the address prefixes it can reach; neighbours propagate those announcements according to policy and commercial agreements. Because BGP historically trusted announcements, mistaken or malicious announcements have occasionally redirected traffic. Resource Public Key Infrastructure (RPKI) lets networks cryptographically check that an announcing network is authorised to originate a prefix, though adoption is incomplete.' },
        { type: 'paragraph', text: '**Anycast** announces the same address from many locations, so that traffic reaches the topologically nearest one. Large DNS services and content delivery networks use anycast heavily. For investigators this means that an address may not correspond to a single physical place, and IP geolocation databases — which are commercial estimates, not authoritative records — can be misleading.' },
        { type: 'paragraph', text: 'Within a single organisation, routing and filtering create **network segments** (for example a mail gateway in a demilitarised zone separate from internal servers). Segmentation limits how far an attacker can move after compromising one system, applying defence in depth at the network level.' },
        { type: 'callout', tone: 'practice', title: 'Common practice, not a protocol rule', text: 'Placing mail gateways and other internet-facing services in a separate segment is widely recommended practice. It is not required by any email standard, and architectures vary — especially with cloud-hosted email.' },
      ],
    },
  ],
  keyTerms: [
    { term: 'Packet', definition: 'A unit of data with a header (addressing and control information) and a payload, forwarded independently across networks.' },
    { term: 'Protocol', definition: 'An agreed set of rules governing the format and order of messages exchanged between systems.' },
    { term: 'TCP/IP model', definition: 'A four-layer model (link, internet, transport, application) describing how internet protocols are organised.' },
    { term: 'OSI model', definition: 'A seven-layer reference model widely used for networking vocabulary and teaching.' },
    { term: 'Encapsulation', definition: 'Wrapping data from a higher layer with a header (and possibly trailer) at each lower layer.' },
    { term: 'Router', definition: 'A device that forwards packets between networks based on destination IP address.' },
    { term: 'Switch', definition: 'A device that forwards frames within a local network based on MAC address.' },
    { term: 'Network address translation (NAT)', definition: 'Rewriting IP addresses (and often ports) as packets pass a device, commonly to share one public address among many private ones.' },
    { term: 'Received header', definition: 'A trace header added by a mail server recording that it received a message, typically including the connecting client’s name and IP address.', glossaryId: 'received-header' },
    { term: 'Trust boundary', definition: 'The point beyond which evidence was created by systems you control and can trust; data from before it may be forged.', glossaryId: 'trust-boundary' },
  ],
  misconceptions: [
    { misconception: 'The internet is one network run by a central authority.', correction: 'It is a network of independently operated networks that cooperate using common protocols such as IP and BGP.' },
    { misconception: 'An IP address always identifies one specific computer or person.', correction: 'NAT, proxies, VPNs, cloud services and anycast mean an address may represent a shared gateway, many users or many locations.' },
    { misconception: 'The OSI model describes exactly how internet protocols work.', correction: 'The OSI model is a reference model useful for vocabulary. Internet protocols were designed around the TCP/IP model and do not map perfectly onto the seven layers.' },
    { misconception: 'A traceroute shows the exact path all traffic takes.', correction: 'It shows one probe path at one moment; routes change, can differ by direction, and some routers do not respond.' },
    { misconception: 'Every IP address in an email header was observed by a trusted server.', correction: 'Only headers added by your own trusted infrastructure reflect observations you can rely on. Anything earlier could have been written by the sender.' },
  ],
  exercise: {
    title: 'Trace the layers of an email handover',
    scenario: 'The fictional server `mail.fabrikam.example` (198.51.100.25) sends a message to Contoso’s mail exchanger `mx1.contoso.example` (203.0.113.10) over the internet. Fabrikam’s server sits behind a firewall; Contoso’s mail exchanger sits in a separate network segment behind its own firewall.',
    tasks: [
      'List, in order, the headers added at each layer as the message leaves Fabrikam’s server.',
      'State which addresses stay the same and which change as the packet crosses routers.',
      'Name the transport protocol and destination port normally used for server-to-server mail.',
      'Explain which IP address Contoso’s server would record in its Received header, and why it is more trustworthy than the text the client supplies about its own name.',
      'Open the multi-hop routing sample in the analyser and identify which Received header was added first.',
    ],
    solution: [
      'Application data (SMTP commands and message) → TCP header (ports) → IP header (source 198.51.100.25, destination 203.0.113.10) → link-layer header (MAC addresses for the first local hop).',
      'Link-layer (MAC) addresses change at every router. The IP source and destination normally stay the same end to end, unless a NAT device rewrites them (for example if Fabrikam’s server uses a private address internally and is translated at its firewall).',
      'TCP, destination port 25 (SMTP between mail servers).',
      'Contoso records the connecting IP address it observed on the TCP connection, for example 198.51.100.25 (or the translated public address if NAT is involved). Completing a TCP connection generally requires the address to receive replies, so it is hard to fake; the HELO/EHLO name the client announces is merely a claim it can set to anything.',
      'Received headers are added at the top as a message travels, so the earliest is at the bottom. Remember that headers below your own trust boundary may be forged.',
    ],
    analyserLink: { label: 'Open the multi-hop routing sample', description: 'A synthetic message that passed through several servers; see how hops are reconstructed.', section: 'routing', sampleId: 'multi-hop-routing' },
  },
  quiz: [
    {
      id: 'f3-q1',
      question: 'Which device forwards traffic between different networks based on destination IP address?',
      options: [
        { id: 'a', text: 'Switch', correct: false, explanation: 'A switch forwards frames within a local network using MAC addresses.' },
        { id: 'b', text: 'Router', correct: true, explanation: 'Correct. Routers connect networks and forward packets using IP routing tables.' },
        { id: 'c', text: 'Wireless access point', correct: false, explanation: 'An access point bridges wireless devices onto a local network; routing is a separate function, even if a home device combines both.' },
        { id: 'd', text: 'Network interface card', correct: false, explanation: 'An interface connects one device to a network; it does not forward traffic between networks.' },
      ],
    },
    {
      id: 'f3-q2',
      question: 'As a packet crosses several routers on the internet, which addresses normally change at each hop?',
      options: [
        { id: 'a', text: 'The source and destination IP addresses', correct: false, explanation: 'IP addresses normally stay the same end to end (unless NAT rewrites them).' },
        { id: 'b', text: 'The link-layer (MAC) addresses', correct: true, explanation: 'Correct. Each hop uses a new link-layer header addressed to the next device on that local link.' },
        { id: 'c', text: 'The TCP port numbers', correct: false, explanation: 'Ports identify the communicating programs and are not changed by ordinary routers (NAT may change them).' },
        { id: 'd', text: 'Nothing changes', correct: false, explanation: 'The link-layer header is replaced at every hop, and the hop limit/TTL is decremented.' },
      ],
    },
    {
      id: 'f3-q3',
      question: 'Which layer of the TCP/IP model is responsible for delivering data between programs using port numbers?',
      options: [
        { id: 'a', text: 'Link', correct: false, explanation: 'The link layer moves frames across a single local link.' },
        { id: 'b', text: 'Internet', correct: false, explanation: 'The internet layer handles IP addressing and routing between networks, not ports.' },
        { id: 'c', text: 'Transport', correct: true, explanation: 'Correct. TCP and UDP use port numbers to identify the sending and receiving programs.' },
        { id: 'd', text: 'Application', correct: false, explanation: 'Application protocols such as SMTP use ports via the transport layer but do not define them.' },
      ],
    },
    {
      id: 'f3-q4',
      question: 'Why might the same public IP address appear in logs for activity by many different people?',
      options: [
        { id: 'a', text: 'Because IP addresses are randomly reassigned for every packet', correct: false, explanation: 'Addresses are not randomly assigned per packet.' },
        { id: 'b', text: 'Because NAT, proxies and carrier networks let many devices share one public address', correct: true, explanation: 'Correct. Shared addresses are common, which limits how much an address alone can identify.' },
        { id: 'c', text: 'Because logs only record the first octet of an address', correct: false, explanation: 'Logs normally record full addresses; the sharing is real, not a logging artefact.' },
      ],
    },
    {
      id: 'f3-q5',
      question: 'In a Received header added by your own mail server, which item is generally more trustworthy?',
      options: [
        { id: 'a', text: 'The host name the client announced in its HELO/EHLO greeting', correct: false, explanation: 'The client chooses this name and can set it to anything.' },
        { id: 'b', text: 'The IP address your server observed on the incoming connection', correct: true, explanation: 'Correct. Completing a TCP connection generally requires the address to receive replies, so it is much harder to fake.' },
        { id: 'c', text: 'Any Received header further down the message', correct: false, explanation: 'Headers below your trust boundary may have been written by the sender and could be forged.' },
        { id: 'd', text: 'The display name in the From header', correct: false, explanation: 'The From display name is free text supplied by the sender and is not network evidence at all.' },
      ],
    },
  ],
  summaryPoints: [
    'The internet is a network of networks; data travels in independently forwarded packets.',
    'Layered models (TCP/IP four layers, OSI seven layers) divide networking into manageable jobs.',
    'Encapsulation adds a header at each layer; link-layer addresses change per hop, IP addresses normally do not.',
    'Switches work within a LAN, routers between networks; firewalls enforce rules; NAT and proxies rewrite or re-originate connections.',
    'An address seen on a completed connection is stronger evidence than any address written inside a message.',
    'Each mail server normally records the connection it accepted in a Received header — the basis of email routing analysis.',
  ],
  references: [
    { title: 'RFC 1122: Requirements for Internet Hosts — Communication Layers', url: 'https://www.rfc-editor.org/rfc/rfc1122.html', publisher: 'RFC Editor' },
    { title: 'RFC 791: Internet Protocol', url: 'https://www.rfc-editor.org/rfc/rfc791.html', publisher: 'RFC Editor' },
    { title: 'RFC 8200: Internet Protocol, Version 6 (IPv6) Specification', url: 'https://www.rfc-editor.org/rfc/rfc8200.html', publisher: 'RFC Editor' },
    { title: 'RFC 9293: Transmission Control Protocol (TCP)', url: 'https://www.rfc-editor.org/rfc/rfc9293.html', publisher: 'RFC Editor' },
    { title: 'RFC 5321: Simple Mail Transfer Protocol (section 4.4, trace information)', url: 'https://www.rfc-editor.org/rfc/rfc5321.html', publisher: 'RFC Editor' },
  ],
  analyserLinks: [
    { label: 'Reconstruct a multi-hop route', description: 'See how Received headers are turned into a sequence of hops, with trust caveats.', section: 'routing', sampleId: 'multi-hop-routing' },
    { label: 'Inspect raw headers', description: 'Look at Received headers in their raw form in a legitimate synthetic message.', section: 'headers', sampleId: 'legitimate-corporate' },
  ],
}

export default chapter
