/** Word and category normalization. Bump NORMALIZATION_VERSION if rules change. */

export const NORMALIZATION_VERSION = 1;

const APOSTROPHES = /[‘’‚‛′ʼʹ`´＇]/g;
const DOUBLE_QUOTES = /[“”„‟«»″＂]/g;
const DASHES = /[‐‑‒–—―−﹘﹣－]/g;

/**
 * Canonical form of a word for identity purposes. Deliberately keeps
 * meaningful punctuation (C++, C#, AT&T) so those stay distinct from "C".
 */
export function normalizeWord(input: string): string {
  let s = input.normalize('NFKC').toLocaleLowerCase('en-US');
  s = s.replace(APOSTROPHES, "'").replace(DOUBLE_QUOTES, '"').replace(DASHES, '-');
  s = s.replace(/\s+/g, ' ').trim();
  // Strip trailing periods and wrapping quotes until stable.
  for (;;) {
    const before = s;
    s = s.replace(/\.+$/, '').trim();
    if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) s = s.slice(1, -1).trim();
    else if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) s = s.slice(1, -1).trim();
    else if (s.startsWith('"') && s.indexOf('"', 1) === -1) s = s.slice(1).trim();
    if (s === before) break;
  }
  return s;
}

/** Kebab-case category key: "Food & drinks" and "Food and drinks" -> "food-and-drinks". */
export function normalizeCategory(label: string): string {
  return label
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(APOSTROPHES, "'")
    .replace(/'/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** Trimmed display text for a category: whitespace collapsed, first letter upper-cased. */
export function displayCategory(label: string): string {
  const s = label.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.charAt(0).toLocaleUpperCase('en-US') + s.slice(1);
}
