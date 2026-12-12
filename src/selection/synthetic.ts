import { seededRng } from '../core/rng';
import type { Rng } from '../core/rng';
import { BUNDLED_LIBRARIES } from '../words/bank';
import { NORMALIZATION_VERSION } from '../words/normalize';
import { pairId } from '../words/pairKey';
import type { Difficulty, WordBank, WordPair } from '../words/types';

export interface SyntheticCategory {
  name: string;
  /** Relative share of pairs. */
  share: number;
}

export interface SyntheticOptions {
  pairs: number;
  seed: number;
  categories?: SyntheticCategory[];
  /** Average number of pairs each word appears in. Default 3. */
  wordReuse?: number;
  /** Fraction of pairs carrying a concept tag; tags group about 8 pairs. Default 0.3. */
  taggedFraction?: number;
  /** Offset into the pseudo-word space so separate banks can avoid sharing words. */
  wordOffset?: number;
}

export const DEFAULT_SYNTHETIC_CATEGORIES: SyntheticCategory[] = [
  { name: 'Food and drinks', share: 14 },
  { name: 'Animals', share: 10 },
  { name: 'Places', share: 10 },
  { name: 'Technology', share: 9 },
  { name: 'Sports', share: 8 },
  { name: 'Entertainment', share: 12 },
  { name: 'Everyday objects', share: 12 },
  { name: 'Nature', share: 7 },
  { name: 'School and work', share: 6 },
  { name: 'Culture', share: 6 },
  { name: 'Travel', share: 4 },
  { name: 'Adult humor', share: 2 },
];

const CONSONANTS = 'bdfgklmnprtvz';
const VOWELS = 'aeiou';

/** Deterministic unique pseudo-word for an integer (3 CV syllables, never plural-looking). */
export function pseudoWord(n: number): string {
  const base = CONSONANTS.length * VOWELS.length;
  let x = n;
  let out = '';
  for (let s = 0; s < 3; s++) {
    const r = x % base;
    x = Math.floor(x / base);
    out += CONSONANTS.charAt(Math.floor(r / VOWELS.length)) + VOWELS.charAt(r % VOWELS.length);
  }
  return out;
}

function pickSkewed(rng: Rng, size: number): number {
  return Math.min(size - 1, Math.floor(size * Math.pow(rng.next(), 1.4)));
}

const DIFFICULTIES_USED: Difficulty[] = ['easy', 'medium', 'hard'];

export function generateSyntheticBank(opts: SyntheticOptions): WordBank {
  const rng = seededRng(opts.seed);
  const cats = opts.categories ?? DEFAULT_SYNTHETIC_CATEGORIES;
  const reuse = opts.wordReuse ?? 3;
  const tagged = opts.taggedFraction ?? 0.3;
  const totalShare = cats.reduce((s, c) => s + c.share, 0);
  const pairs: WordPair[] = [];
  const seen = new Set<string>();
  let wordBase = opts.wordOffset ?? 0;
  const tagCount = Math.max(1, Math.ceil((opts.pairs * tagged) / 8));
  const now = '2025-01-01T00:00:00.000Z';

  cats.forEach((cat, ci) => {
    const isLast = ci === cats.length - 1;
    const target = isLast
      ? opts.pairs - pairs.length
      : Math.min(opts.pairs - pairs.length, Math.round((opts.pairs * cat.share) / totalShare));
    if (target <= 0) return;
    const vocab = Math.max(12, Math.ceil((2 * target) / reuse));
    let made = 0;
    let attempts = 0;
    while (made < target && attempts < target * 30) {
      attempts++;
      const a = pseudoWord(wordBase + pickSkewed(rng, vocab));
      const b = pseudoWord(wordBase + pickSkewed(rng, vocab));
      if (a === b) continue;
      const id = pairId(a, b);
      if (seen.has(id)) continue;
      seen.add(id);
      pairs.push({
        id,
        wordA: a,
        wordB: b,
        category: cat.name,
        difficulty: DIFFICULTIES_USED[Math.floor(rng.next() * DIFFICULTIES_USED.length)] as Difficulty,
        conceptTags: rng.next() < tagged ? [`grp-${opts.seed}-${Math.floor(rng.next() * tagCount)}`] : [],
        libraryIds: ['originals'],
        addedAt: now,
      });
      made++;
    }
    wordBase += vocab;
  });

  return {
    schemaVersion: 1,
    normalizationVersion: NORMALIZATION_VERSION,
    libraries: BUNDLED_LIBRARIES.map((l) => ({ ...l })),
    pairs,
    idAliases: {},
  };
}
