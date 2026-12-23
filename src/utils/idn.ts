// The trailing slash selects the userland package instead of the deprecated Node built-in.
import { toASCII, toUnicode } from 'punycode/'

/** Converts a hostname to its ASCII (Punycode) form; returns the input when conversion fails. */
export function hostToAscii(host: string): string {
  try {
    return toASCII(host.toLowerCase())
  } catch {
    return host.toLowerCase()
  }
}

/** Converts a hostname to its Unicode form; returns the input when conversion fails. */
export function hostToUnicode(host: string): string {
  try {
    return toUnicode(host.toLowerCase())
  } catch {
    return host.toLowerCase()
  }
}

export function hasPunycodeLabel(host: string): boolean {
  return host.toLowerCase().split('.').some(label => label.startsWith('xn--'))
}

export function hasNonAscii(text: string): boolean {
  return /[^\x00-\x7f]/.test(text)
}
