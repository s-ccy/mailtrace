/**
 * Local catalogue of the MITRE ATT&CK techniques MailTrace may reference.
 * IDs and names were checked against https://attack.mitre.org (Enterprise matrix).
 */
export interface MitreTechnique {
  id: string
  name: string
  url: string
  description: string
}

export const MITRE_TECHNIQUES = {
  T1566: {
    id: 'T1566',
    name: 'Phishing',
    url: 'https://attack.mitre.org/techniques/T1566/',
    description: 'Adversaries send phishing messages to gain access to victim systems.',
  },
  'T1566.001': {
    id: 'T1566.001',
    name: 'Phishing: Spearphishing Attachment',
    url: 'https://attack.mitre.org/techniques/T1566/001/',
    description: 'Phishing messages with a malicious attachment that the recipient is induced to open.',
  },
  'T1566.002': {
    id: 'T1566.002',
    name: 'Phishing: Spearphishing Link',
    url: 'https://attack.mitre.org/techniques/T1566/002/',
    description: 'Phishing messages with a link the recipient is induced to follow.',
  },
  'T1583.001': {
    id: 'T1583.001',
    name: 'Acquire Infrastructure: Domains',
    url: 'https://attack.mitre.org/techniques/T1583/001/',
    description: 'Adversaries acquire domains, for example look-alike domains, for use during targeting.',
  },
  T1589: {
    id: 'T1589',
    name: 'Gather Victim Identity Information',
    url: 'https://attack.mitre.org/techniques/T1589/',
    description: 'Adversaries gather identity information such as credentials, for example through phishing for information.',
  },
} as const satisfies Record<string, MitreTechnique>

export type MitreTechniqueId = keyof typeof MITRE_TECHNIQUES

export const MITRE_CAVEAT =
  'This is a possible association based on technical indicators, not proof of adversary activity or intent. Legitimate messages can share these characteristics.'
