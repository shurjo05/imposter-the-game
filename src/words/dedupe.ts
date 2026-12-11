import { normalizeWord } from './normalize';
import { pairId } from './pairKey';
import { fuzzyEligible, fuzzyMatch, keysIntersect, tokenCount, wordKeys } from './variants';
import type { WordPair } from './types';

export type DedupeResult =
  | { kind: 'exact'; pairId: string }
  | { kind: 'near'; pairId: string }
  | { kind: 'none' };

interface Entry {
  pair: Pick<WordPair, 'id' | 'wordA' | 'wordB'>;
  normA: string;
  normB: string;
  keysA: string[];
  keysB: string[];
}

/**
 * Fuzzy bucket keys. One edit (insert, delete, substitute or adjacent swap)
 * touches at most two adjacent positions, so for length >= 7 the first 3 or the
 * last 3 characters survive (phrases, length >= 6: first 2 / last 2). Two
 * matching words therefore always share one of the two keys.
 */
function fuzzyBuckets(norm: string): [string, string] {
  const t = tokenCount(norm);
  const k = t === 1 ? 3 : 2;
  return [`p|${t}|${norm.slice(0, k)}`, `s|${t}|${norm.slice(-k)}`];
}

/**
 * Incremental duplicate index. Exact: pair id. Near: BOTH sides are trivial
 * variants of the two sides of an existing pair (either orientation). A single
 * shared word is never enough. Candidates come from the key index and from
 * fuzzy buckets (first letter, token count, length), never a full scan.
 */
export class DedupeIndex {
  private readonly exact = new Map<string, Entry>();
  private readonly keyIndex = new Map<string, Set<string>>();
  private readonly fuzzyIndex = new Map<string, Set<string>>();

  constructor(pairs: readonly Pick<WordPair, 'id' | 'wordA' | 'wordB'>[] = []) {
    for (const p of pairs) this.add(p);
  }

  get size(): number {
    return this.exact.size;
  }

  has(id: string): boolean {
    return this.exact.has(id);
  }

  add(pair: Pick<WordPair, 'id' | 'wordA' | 'wordB'>): void {
    if (this.exact.has(pair.id)) return;
    const normA = normalizeWord(pair.wordA);
    const normB = normalizeWord(pair.wordB);
    const entry: Entry = { pair, normA, normB, keysA: wordKeys(pair.wordA), keysB: wordKeys(pair.wordB) };
    this.exact.set(pair.id, entry);
    for (const k of [...entry.keysA, ...entry.keysB]) {
      let set = this.keyIndex.get(k);
      if (!set) this.keyIndex.set(k, (set = new Set()));
      set.add(pair.id);
    }
    for (const n of [normA, normB]) {
      if (!fuzzyEligible(n)) continue;
      for (const b of fuzzyBuckets(n)) {
        let set = this.fuzzyIndex.get(b);
        if (!set) this.fuzzyIndex.set(b, (set = new Set()));
        set.add(pair.id);
      }
    }
  }

  private candidates(norm: string, keys: readonly string[], out: Set<string>): void {
    for (const k of keys) {
      const set = this.keyIndex.get(k);
      if (set) for (const id of set) out.add(id);
    }
    if (fuzzyEligible(norm)) {
      for (const b of fuzzyBuckets(norm)) {
        const set = this.fuzzyIndex.get(b);
        if (set) for (const id of set) out.add(id);
      }
    }
  }

  /** Throws if both words normalize identically (callers reject those earlier). */
  check(wordA: string, wordB: string): DedupeResult {
    const id = pairId(wordA, wordB);
    if (this.exact.has(id)) return { kind: 'exact', pairId: id };
    const normA = normalizeWord(wordA);
    const normB = normalizeWord(wordB);
    const keysA = wordKeys(wordA);
    const keysB = wordKeys(wordB);
    // A near duplicate needs a candidate on each side, so intersect the two sets.
    const candA = new Set<string>();
    const candB = new Set<string>();
    this.candidates(normA, keysA, candA);
    this.candidates(normB, keysB, candB);
    const [small, large] = candA.size <= candB.size ? [candA, candB] : [candB, candA];
    const cands: string[] = [];
    for (const cid of small) if (large.has(cid)) cands.push(cid);
    const side = (ka: string[], na: string, kb: string[], nb: string): boolean =>
      keysIntersect(ka, kb) || fuzzyMatch(na, nb);
    for (const cid of cands) {
      const e = this.exact.get(cid);
      if (!e) continue;
      if (
        (side(keysA, normA, e.keysA, e.normA) && side(keysB, normB, e.keysB, e.normB)) ||
        (side(keysA, normA, e.keysB, e.normB) && side(keysB, normB, e.keysA, e.normA))
      ) {
        return { kind: 'near', pairId: cid };
      }
    }
    return { kind: 'none' };
  }
}

