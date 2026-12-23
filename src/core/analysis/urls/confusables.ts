/**
 * Small, documented map of characters from other scripts that are visually
 * confusable with Latin letters or digits in common fonts. It is intentionally
 * limited to frequently abused lower-case characters (hostnames are compared in
 * lower case after IDNA processing) and is not a replacement for the full
 * Unicode confusables data (Unicode Technical Standard #39). Entries were
 * compiled for MailTrace from the Unicode code charts.
 */
export const CONFUSABLES: Readonly<Record<string, string>> = {
  // Cyrillic
  '\u0430': 'a', // а CYRILLIC SMALL LETTER A
  '\u0441': 'c', // с CYRILLIC SMALL LETTER ES
  '\u0501': 'd', // ԁ CYRILLIC SMALL LETTER KOMI DE
  '\u0435': 'e', // е CYRILLIC SMALL LETTER IE
  '\u04bb': 'h', // һ CYRILLIC SMALL LETTER SHHA
  '\u0456': 'i', // і CYRILLIC SMALL LETTER BYELORUSSIAN-UKRAINIAN I
  '\u0458': 'j', // ј CYRILLIC SMALL LETTER JE
  '\u043a': 'k', // к CYRILLIC SMALL LETTER KA
  '\u04cf': 'l', // ӏ CYRILLIC SMALL LETTER PALOCHKA
  '\u043e': 'o', // о CYRILLIC SMALL LETTER O
  '\u0440': 'p', // р CYRILLIC SMALL LETTER ER
  '\u051b': 'q', // ԛ CYRILLIC SMALL LETTER QA
  '\u0455': 's', // ѕ CYRILLIC SMALL LETTER DZE
  '\u0461': 'w', // ѡ CYRILLIC SMALL LETTER OMEGA
  '\u051d': 'w', // ԝ CYRILLIC SMALL LETTER WE
  '\u0445': 'x', // х CYRILLIC SMALL LETTER HA
  '\u0443': 'y', // у CYRILLIC SMALL LETTER U
  '\u0432': 'b', // в CYRILLIC SMALL LETTER VE (similar in some fonts)
  // Greek
  '\u03b1': 'a', // α GREEK SMALL LETTER ALPHA
  '\u03b5': 'e', // ε GREEK SMALL LETTER EPSILON
  '\u03b9': 'i', // ι GREEK SMALL LETTER IOTA
  '\u03ba': 'k', // κ GREEK SMALL LETTER KAPPA
  '\u03bd': 'v', // ν GREEK SMALL LETTER NU
  '\u03bf': 'o', // ο GREEK SMALL LETTER OMICRON
  '\u03c1': 'p', // ρ GREEK SMALL LETTER RHO
  '\u03c4': 't', // τ GREEK SMALL LETTER TAU
  '\u03c5': 'u', // υ GREEK SMALL LETTER UPSILON
  '\u03c7': 'x', // χ GREEK SMALL LETTER CHI
  // Latin extensions and symbols
  '\u0131': 'i', // ı LATIN SMALL LETTER DOTLESS I
  '\u0261': 'g', // ɡ LATIN SMALL LETTER SCRIPT G
  '\u0251': 'a', // ɑ LATIN SMALL LETTER ALPHA
  '\u217c': 'l', // ⅼ SMALL ROMAN NUMERAL FIFTY
  '\u2170': 'i', // ⅰ SMALL ROMAN NUMERAL ONE
  // Armenian
  '\u0585': 'o', // օ ARMENIAN SMALL LETTER OH
  '\u0578': 'n', // ո ARMENIAN SMALL LETTER VO
  '\u057d': 'u', // ս ARMENIAN SMALL LETTER SEH
}

/**
 * ASCII sequences that look alike in many fonts (e.g. "rn" vs "m"). Used to
 * build a comparison "skeleton" for lookalike detection; order matters.
 */
export const ASCII_LOOKALIKE_SEQUENCES: ReadonlyArray<readonly [RegExp, string]> = [
  [/rn/g, 'm'],
  [/vv/g, 'w'],
  [/cl/g, 'd'],
  [/0/g, 'o'],
  [/1/g, 'l'],
  [/!/g, 'l'],
  [/5/g, 's'],
  [/3/g, 'e'],
  [/\$/g, 's'],
]

export interface ConfusableHit {
  character: string
  codePoint: string
  resembles: string
}

export function codePointLabel(char: string): string {
  return `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`
}

export function findConfusables(text: string): ConfusableHit[] {
  const hits: ConfusableHit[] = []
  const seen = new Set<string>()
  for (const char of text) {
    const resembles = CONFUSABLES[char]
    if (resembles && !seen.has(char)) {
      seen.add(char)
      hits.push({ character: char, codePoint: codePointLabel(char), resembles })
    }
  }
  return hits
}

/** Lower-cases the text and replaces confusable characters and sequences with their Latin lookalikes. */
export function skeleton(text: string): string {
  let result = ''
  for (const char of text.toLowerCase()) result += CONFUSABLES[char] ?? char
  for (const [pattern, replacement] of ASCII_LOOKALIKE_SEQUENCES) result = result.replace(pattern, replacement)
  return result
}
