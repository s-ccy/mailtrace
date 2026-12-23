import type { AuthProtocol, AuthSourceType } from '../types'

const SPF: Record<string, string> = {
  pass: 'SPF pass: the connecting IP address was authorised by the SPF record of the evaluated domain (normally the envelope sender / MAIL FROM, which can differ from the visible From address).',
  fail: 'SPF fail: the domain owner states that the connecting IP address is not authorised to send for this domain.',
  softfail: 'SPF softfail: the domain owner suggests the IP address is probably not authorised but asks receivers not to reject outright (~all).',
  neutral: 'SPF neutral: the domain owner makes no assertion about this IP address (?all).',
  none: 'SPF none: no SPF record was found for the evaluated domain, or no domain could be evaluated.',
  temperror: 'SPF temperror: a temporary error (usually DNS) prevented evaluation; a later retry might succeed.',
  permerror: 'SPF permerror: the SPF record could not be interpreted (for example a syntax error or too many DNS lookups).',
  policy: 'SPF policy: the receiver applied a local policy rather than a standard SPF result.',
}

const DKIM: Record<string, string> = {
  pass: 'DKIM pass: a signature verified, proving that the signed header fields and body were not changed since the domain in d= signed them. It does not prove that the visible From domain signed it.',
  fail: 'DKIM fail: a signature was present but did not verify; the message may have been altered in transit (for example by a mailing list) or the signature may be forged.',
  neutral: 'DKIM neutral: a signature was present but could not be processed for a reason that does not indicate failure.',
  none: 'DKIM none: the message was not signed, or no signature was evaluated.',
  policy: 'DKIM policy: a signature verified but was not accepted because of local policy (for example a weak key or algorithm).',
  temperror: 'DKIM temperror: a temporary error (usually retrieving the public key from DNS) prevented verification.',
  permerror: 'DKIM permerror: the signature or public key could not be processed (for example missing tags or a revoked key).',
}

const DMARC: Record<string, string> = {
  pass: 'DMARC pass: at least one authenticated identifier (SPF or DKIM) aligned with the visible From domain.',
  fail: 'DMARC fail: neither an aligned SPF pass nor an aligned DKIM pass was found for the From domain. The domain owner\'s policy decides how receivers should treat this.',
  none: 'DMARC none: no DMARC policy record was found for the From domain, so no DMARC evaluation was possible.',
  temperror: 'DMARC temperror: a temporary error prevented DMARC evaluation.',
  permerror: 'DMARC permerror: the DMARC record could not be interpreted.',
  bestguesspass: 'DMARC "bestguesspass" is a vendor-specific result meaning no DMARC record exists, but the message would have passed if one had.',
}

const ARC: Record<string, string> = {
  pass: 'ARC pass: the reporting system found a valid ARC chain, meaning intermediaries that handled the message recorded their authentication results.',
  fail: 'ARC fail: the ARC chain was found to be broken or invalid.',
  none: 'ARC none: no ARC chain was present.',
}

const TABLES: Record<AuthProtocol, Record<string, string>> = { spf: SPF, dkim: DKIM, dmarc: DMARC, arc: ARC }

export function explainResult(protocol: AuthProtocol, result: string): string {
  return TABLES[protocol][result.toLowerCase()] ?? `${protocol.toUpperCase()} result "${result}" is not a standard value; consult the reporting system's documentation.`
}

export function recommendedStepsFor(protocol: AuthProtocol, result: string, basis: AuthSourceType): string[] {
  const steps: string[] = []
  const r = result.toLowerCase()
  if (basis === 'reported') steps.push('Confirm the reporting system (authserv-id) is your own mail infrastructure before relying on this result.')
  if (protocol === 'spf') {
    if (r === 'pass') steps.push('Check whether the SPF domain aligns with the From domain; an SPF pass for an unrelated domain does not authenticate the visible sender.')
    else if (r === 'fail' || r === 'softfail') steps.push('Check whether the message was forwarded (forwarding commonly breaks SPF) before treating this as spoofing.')
    else if (r === 'temperror' || r === 'permerror') steps.push('Treat SPF as inconclusive; review the domain\'s SPF record with an approved DNS tool if needed.')
  } else if (protocol === 'dkim') {
    if (r === 'pass') steps.push('Check whether the signing domain (d=) aligns with the From domain.')
    else if (r === 'fail') steps.push('Look for mailing-list footers, subject tags or gateways that modify messages, then compare with other indicators.')
  } else if (protocol === 'dmarc') {
    if (r === 'fail') steps.push('Combine with identity and URL findings; a DMARC failure on a domain that publishes a policy is a strong spoofing indicator.')
    else if (r === 'none') steps.push('Without a DMARC policy the From domain is easier to spoof; rely more heavily on other indicators.')
  }
  if (basis !== 'independently-verified' && protocol !== 'arc') steps.push('Optionally run online verification (opt-in DNS lookups) to obtain an independent result.')
  return steps
}
