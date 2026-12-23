/** Scripts detected for mixed-script (homograph) analysis. Common/Inherited characters are ignored. */
const SCRIPTS: ReadonlyArray<readonly [string, RegExp]> = [
  ['Latin', /\p{Script=Latin}/u],
  ['Cyrillic', /\p{Script=Cyrillic}/u],
  ['Greek', /\p{Script=Greek}/u],
  ['Armenian', /\p{Script=Armenian}/u],
  ['Georgian', /\p{Script=Georgian}/u],
  ['Hebrew', /\p{Script=Hebrew}/u],
  ['Arabic', /\p{Script=Arabic}/u],
  ['Devanagari', /\p{Script=Devanagari}/u],
  ['Thai', /\p{Script=Thai}/u],
  ['Han', /\p{Script=Han}/u],
  ['Hiragana', /\p{Script=Hiragana}/u],
  ['Katakana', /\p{Script=Katakana}/u],
  ['Hangul', /\p{Script=Hangul}/u],
  ['Cherokee', /\p{Script=Cherokee}/u],
]

export function scriptOf(char: string): string | undefined {
  for (const [name, pattern] of SCRIPTS) if (pattern.test(char)) return name
  if (/[\p{Script=Common}\p{Script=Inherited}]/u.test(char)) return undefined
  return 'Other'
}

/** Distinct scripts used in the text, in order of first appearance. */
export function scriptsIn(text: string): string[] {
  const found: string[] = []
  for (const char of text) {
    const script = scriptOf(char)
    if (script && !found.includes(script)) found.push(script)
  }
  return found
}

/**
 * True when a single label mixes scripts in a way commonly used for homograph
 * attacks. Han with Hiragana/Katakana (Japanese) and Han with Hangul are normal
 * combinations and are not reported.
 */
export function isSuspiciousMixedScript(label: string): boolean {
  const scripts = scriptsIn(label).filter(script => script !== 'Hiragana' && script !== 'Katakana' && script !== 'Hangul')
  return new Set(scripts.map(script => (script === 'Han' ? 'CJK' : script))).size > 1
}
