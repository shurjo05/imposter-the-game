import { TOKEN_ALIASES } from './aliases';
import { normalizeWord } from './normalize';

/** Words that look plural (or must not be touched) but are left alone. */
const SINGULAR_EXCEPTIONS = new Set([
  'glasses', 'news', 'series', 'species', 'chess', 'bus', 'gas', 'physics', 'mathematics',
  'pants', 'jeans', 'shorts', 'chips', 'dice', 'lens', 'plus', 'always', 'christmas', 'texas',
  'paris', 'athens', 'mars', 'venus', 'lotus', 'cactus', 'virus', 'bonus', 'campus', 'status',
  'focus', 'circus', 'genius', 'octopus', 'hippopotamus', 'atlas', 'canvas', 'gps', 'ios',
  'sunglasses', 'scissors', 'trousers', 'leggings', 'tights', 'goggles', 'headphones',
  'earphones', 'pliers', 'tweezers', 'binoculars', 'clothes', 'thanks', 'politics',
  'economics', 'athletics', 'gymnastics', 'ethics', 'tennis', 'iris', 'kiss', 'class',
]);

function singularToken(token: string): string {
  if (token.length < 4 || SINGULAR_EXCEPTIONS.has(token)) return token;
  if (token.endsWith('ies')) return token.slice(0, -3) + 'y';
  if (/(ses|xes|ches|shes)$/.test(token)) return token.slice(0, -2);
  if (token.endsWith('s') && !/[sui]s$/.test(token)) return token.slice(0, -1);
  return token;
}

function aliasToken(token: string): string {
  return TOKEN_ALIASES[token] ?? token;
}

function tokenize(norm: string): string[] {
  return norm.split(/[\s-]+/).filter((t) => t.length > 0);
}

/**
 * Equivalence keys for one word. Two words sharing any key are treated as the
 * same word. Conservative: normalization, hyphen/space folding, alias table and
 * a guarded singular. No fuzzy matching here.
 */
export function wordKeys(word: string): string[] {
  const norm = normalizeWord(word);
  const keys = new Set<string>();
  if (!norm) return [];
  keys.add(norm);
  const tokens = tokenize(norm);
  keys.add(tokens.join(''));
  if (tokens.length === 0) return [...keys];

  const aliased = tokens.map(aliasToken);
  const allSingular = aliased.map(singularToken);
  const lastSingular = aliased.map((t, i) => (i === aliased.length - 1 ? singularToken(t) : t));
  for (const variant of [aliased, allSingular, lastSingular]) {
    keys.add(variant.join(' '));
    keys.add(variant.join(''));
  }
  return [...keys];
}

/** Single-token words must be at least this long for the fuzzy (edit distance) rule. */
export const FUZZY_MIN_LEN_SINGLE = 8;
/** Multi-token phrases: minimum normalized length for the fuzzy rule. */
export const FUZZY_MIN_LEN_PHRASE = 6;

export function tokenCount(norm: string): number {
  return tokenize(norm).length;
}

/**
 * Whether a normalized word may take part in fuzzy matching. Single tokens need
 * length >= 8: at length 6-7 one edit routinely yields a different real word
 * (Tinder/Tender, coffee/toffee, bear/beer, pasta/paste), so only long single
 * words, where a typo is far likelier than a different word, are matched.
 */
export function fuzzyEligible(norm: string): boolean {
  return tokenCount(norm) === 1 ? norm.length >= FUZZY_MIN_LEN_SINGLE : norm.length >= FUZZY_MIN_LEN_PHRASE;
}

/** Optimal-string-alignment Damerau-Levenshtein, bailing out early beyond `max`. */
export function damerauLevenshtein(a: string, b: string, max = 1): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length;
  const n = b.length;
  let prev2: number[] = [];
  let prev: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur: number[] = [i];
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min((prev[j] as number) + 1, (cur[j - 1] as number) + 1, (prev[j - 1] as number) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, (prev2[j - 2] as number) + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[n] as number;
}

/** Fuzzy rule on already-normalized words. */
export function fuzzyMatch(na: string, nb: string): boolean {
  if (!fuzzyEligible(na) || !fuzzyEligible(nb)) return false;
  if (na.charAt(0) !== nb.charAt(0)) return false;
  if (tokenCount(na) !== tokenCount(nb)) return false;
  return damerauLevenshtein(na, nb, 1) <= 1;
}

export function keysIntersect(a: readonly string[], b: readonly string[]): boolean {
  if (a.length > b.length) return keysIntersect(b, a);
  const set = new Set(b);
  return a.some((k) => set.has(k));
}

/** True when two words are the same word modulo spelling/plural/spacing, or a long-word typo. */
export function isTrivialVariant(a: string, b: string): boolean {
  if (keysIntersect(wordKeys(a), wordKeys(b))) return true;
  return fuzzyMatch(normalizeWord(a), normalizeWord(b));
}
