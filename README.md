# MailTrace

MailTrace is an offline-first email investigation and learning tool. It analyses email on your device and does not render message HTML, load remote resources from messages, or follow suspicious links. This rewrite is still being integrated; the complete browser build has not yet been verified.

## Run and verify

Use a Node.js release supported by the installed Vite version (see the [Vite requirements](https://vite.dev/guide/#scaffolding-your-first-vite-project)).

| Command | What it does |
| --- | --- |
| `npm ci` | Installs dependency versions from the lockfile. |
| `npm run dev` | Starts a local Vite development server; open the URL it prints. |
| `npm test` | Runs the parser and analysis tests once. |
| `npm run lint` | Checks the source with Oxlint. |
| `npm run build` | Runs TypeScript checks and writes static build files to `dist`. |
| `npm run preview` | Serves the built files locally for production-build testing. |

## Investigate a message

1. In your mail client, open the original source or internet headers. Paste the headers into **Phishing Analyser**, or import a file. Choose an entry when importing a mailbox.
2. Compare identities and reported authentication claims, then inspect the listed Received hops and link destinations. Findings are indicators, not a phishing verdict.
3. Use **Export** for JSON or HTML. The default omits the message body, raw headers, subject and filename and redacts common address and URL details. It still includes technical evidence such as domains and IP addresses; review it before sharing. Open the HTML report locally and use your browser's print-to-PDF option if needed.

Linked technical terms in analyser explanations open the relevant Learning Centre section. Raw message content and extracted addresses remain non-clickable.
RFC references in app-authored explanations and learning materials link to the RFC Editor in a new tab; opening them requires internet access.

The sample library contains 24 fictional messages, including benign edge cases, impersonation, routing, authentication, link and attachment examples. Older `sample=invoice` links open the invoice example.
The Learning Centre currently includes all 8 Everyday Email Security chapters, 8 Foundations chapters and 15 SOC chapters; the remaining Foundations and SOC chapters are not yet available.
SOC Training currently includes four laboratory scenarios, two case studies and a ten-step guided investigation; additional scenarios and case studies are not yet available.

| Input | Current support |
| --- | --- |
| Pasted headers | Complete or partial blocks. Body checks need the full message; prefer the original EML for byte-sensitive verification. |
| EML | Headers, MIME, plain text, HTML source and attachment metadata. Attachments are not opened. |
| MBOX | Streams common `From `-delimited archives and lets you select a message. Content-Length variants and ambiguous separators may not parse correctly. |
| MSG | Partial support for transport headers, body properties and attachment metadata. If original headers are missing, reconstructed fields do not substitute for them. |
| PST | Best-effort folder and message extraction. Protected or corrupted files can be rejected. |
| OST | Best-effort Outlook cache extraction. Caches may be incomplete or protected; support for compressed 4 KiB pages is experimental. |

Default limits include 25 MiB per message, 2 GiB per container, 500 messages per container, 512 KiB per header block, 500 URL occurrences and 120 seconds per parse. MSG, PST and OST have only been tested with synthetic files; compatibility with real Outlook files is not verified. These formats do not provide the original MIME body required for independent DKIM verification.

**Settings** offers **System default** (the default), **Light** and **Dark**. Online authentication verification is off by default. If enabled and confirmed, it sends DNS queries to the chosen resolver, which can see the names queried and the device's IP address. MailTrace stops SPF evaluation if a query would disclose a sender mailbox. Current DNS records may not match the records at delivery time. Reported authentication and inferred alignment are not independent verification. Received hops do not prove the complete delivery path.

## Structure and deployment

- [Core](./src/core) contains parsing, analysis and reporting. [Workers](./src/workers) run background parsing and analysis.
- [App](./src/app) and [features](./src/features) contain the routed React UI. The analyser keeps its input, results and selected view in memory while navigating; reset or reload clears message data. Preferences are stored separately.
- Deploy the contents of `dist` to a static host. Hash routing and relative asset paths support hosting under a subpath. No backend is needed.
- For GitHub Pages, select **GitHub Actions** as the source in **Settings → Pages**, then run the **Deploy MailTrace to Pages** workflow from the Actions tab. It also runs on pushes to `main`. The workflow has not yet been run on GitHub.

Tauri desktop and Capacitor Android projects are configured. Native builds and GitHub Actions have not run in this workspace.
