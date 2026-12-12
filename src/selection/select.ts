import { pickWeighted } from '../core/rng';
import type { Rng } from '../core/rng';
import { conceptKeys } from '../words/concepts';
import { normalizeCategory } from '../words/normalize';
import { wordKeys } from '../words/variants';
import type { Difficulty, WordBank } from '../words/types';
import { playedPairIds } from './history';
import { DEFAULT_SELECTION_CONFIG } from './types';
import type { PlayHistory, SelectionConfig, SelectionDiagnostics, SelectionFilters, SelectionResult } from './types';

export const ADULT_CATEGORY_KEY = 'adult-humor';

/** Per-pair precomputed data, parallel arrays indexed like `bank.pairs`. */
export interface SelectionIndex {
  readonly size: number;
  readonly ids: string[];
  /** Interned word-key ids per pair (union of both words' keys). */
  readonly wordKeyIds: Int32Array[];
  /** Interned concept-key ids per pair. */
  readonly conceptKeyIds: Int32Array[];
  readonly wordKeyIntern: Map<string, number>;
  readonly conceptKeyIntern: Map<string, number>;
  readonly categories: string[];
  readonly difficulties: Difficulty[];
  /** Libraries containing each pair. */
  readonly libraryIds: readonly (readonly string[])[];
}

function intern(table: Map<string, number>, keys: readonly string[]): Int32Array {
  const out = new Int32Array(keys.length);
  keys.forEach((k, j) => {
    let id = table.get(k);
    if (id === undefined) table.set(k, (id = table.size));
    out[j] = id;
  });
  return out;
}

export function buildSelectionIndex(bank: WordBank): SelectionIndex {
  const n = bank.pairs.length;
  const idx = {
    size: n,
    ids: new Array<string>(n),
    wordKeyIds: new Array<Int32Array>(n),
    conceptKeyIds: new Array<Int32Array>(n),
    wordKeyIntern: new Map<string, number>(),
    conceptKeyIntern: new Map<string, number>(),
    categories: new Array<string>(n),
    difficulties: new Array<Difficulty>(n),
    libraryIds: new Array<readonly string[]>(n),
  };
  const catCache = new Map<string, string>();
  for (let i = 0; i < n; i++) {
    const p = bank.pairs[i];
    if (!p) continue;
    idx.ids[i] = p.id;
    idx.wordKeyIds[i] = intern(idx.wordKeyIntern, [...new Set([...wordKeys(p.wordA), ...wordKeys(p.wordB)])]);
    idx.conceptKeyIds[i] = intern(idx.conceptKeyIntern, conceptKeys(p));
    let c = catCache.get(p.category);
    if (c === undefined) catCache.set(p.category, (c = normalizeCategory(p.category)));
    idx.categories[i] = c;
    idx.difficulties[i] = p.difficulty;
    idx.libraryIds[i] = p.libraryIds;
  }
  return idx;
}

const indexCache = new WeakMap<WordBank, SelectionIndex>();

/** Cached by bank identity (banks are treated as immutable). */
export function getSelectionIndex(bank: WordBank): SelectionIndex {
  let idx = indexCache.get(bank);
  if (!idx) indexCache.set(bank, (idx = buildSelectionIndex(bank)));
  return idx;
}

export interface SelectPairParams {
  bank: WordBank;
  history: PlayHistory;
  filters: SelectionFilters;
  config?: SelectionConfig;
  rng: Rng;
  /** Diagnostics are always cheap and always returned; kept for API symmetry. */
  includeDiagnostics?: boolean;
  /** Optional prebuilt index (defaults to the cached index for `bank`). */
  index?: SelectionIndex;
}

const MIN_CONCEPT_MULTIPLIER = 0.05;

function diag(partial: Partial<SelectionDiagnostics>): SelectionDiagnostics {
  return {
    eligibleAfterFilters: 0,
    unplayed: 0,
    strictCandidates: 0,
    effectiveWordCooldown: 0,
    relaxed: false,
    conceptPenalized: 0,
    ...partial,
  };
}

/** Descending cooldown levels: W, floor(W/2), ..., 1, 0. */
function cooldownLevels(w: number): number[] {
  const levels: number[] = [];
  let cur = Math.max(0, Math.floor(w));
  while (cur > 0) {
    levels.push(cur);
    cur = Math.floor(cur / 2);
  }
  levels.push(0);
  return levels;
}

export function selectPair(params: SelectPairParams): SelectionResult {
  const { bank, history, filters, rng } = params;
  const config = params.config ?? DEFAULT_SELECTION_CONFIG;
  const idx = params.index ?? getSelectionIndex(bank);

  if (filters.libraryIds.length === 0) return { ok: false, reason: 'no_libraries', diagnostics: diag({}) };

  // 1. Filters.
  const libs = new Set(filters.libraryIds);
  const cats = new Set(filters.categories.map(normalizeCategory));
  const allCats = cats.size === 0;
  const diffs = new Set<Difficulty>(filters.difficulties);
  const excluded = new Map<string, Set<string>>();
  for (const [libId, topics] of Object.entries(filters.excludedTopics ?? {})) {
    if (topics.length > 0) excluded.set(libId, new Set(topics.map(normalizeCategory)));
  }
  const eligible: number[] = [];
  for (let i = 0; i < idx.size; i++) {
    // A pair in several libraries is one entry: eligible if any switched-on library that contains it allows its topic.
    const cat = idx.categories[i] as string;
    if (!(idx.libraryIds[i] ?? []).some((libId) => libs.has(libId) && !excluded.get(libId)?.has(cat))) continue;
    if (cat === ADULT_CATEGORY_KEY) {
      if (!filters.includeAdult || !(allCats || cats.has(cat))) continue;
    } else if (!allCats && !cats.has(cat)) continue;
    if (diffs.size > 0 && !diffs.has(idx.difficulties[i] as Difficulty)) continue;
    eligible.push(i);
  }
  if (eligible.length === 0) return { ok: false, reason: 'empty_pool', diagnostics: diag({}) };

  // 2. Never-relaxed no-repeat rule.
  const played = playedPairIds(history, bank.idAliases);
  const unplayed: number[] = [];
  for (const i of eligible) if (!played.has(idx.ids[i] as string)) unplayed.push(i);
  if (unplayed.length === 0) {
    return { ok: false, reason: 'exhausted', diagnostics: diag({ eligibleAfterFilters: eligible.length }) };
  }

  // 3. Word cooldown with progressive relaxation. last = sequence of the most recent consumption.
  const last = history.nextSequence - 1;
  const lastWordSeq = new Int32Array(idx.wordKeyIntern.size).fill(-1);
  const lastConceptSeq = new Int32Array(idx.conceptKeyIntern.size).fill(-1);
  for (const e of history.events) {
    for (const k of e.wordKeys) {
      const id = idx.wordKeyIntern.get(k);
      if (id !== undefined && (lastWordSeq[id] as number) < e.sequence) lastWordSeq[id] = e.sequence;
    }
    for (const k of e.conceptKeys) {
      const id = idx.conceptKeyIntern.get(k);
      if (id !== undefined && (lastConceptSeq[id] as number) < e.sequence) lastConceptSeq[id] = e.sequence;
    }
  }
  // distance since last use of any of the pair's words (Infinity if never / long ago).
  const wordDistance = new Float64Array(unplayed.length);
  for (let u = 0; u < unplayed.length; u++) {
    let d = Infinity;
    const ids = idx.wordKeyIds[unplayed[u] as number] as Int32Array;
    for (let j = 0; j < ids.length; j++) {
      const s = lastWordSeq[ids[j] as number] as number;
      if (s >= 0 && last - s < d) d = last - s;
    }
    wordDistance[u] = d;
  }
  const levels = cooldownLevels(config.wordCooldownGames);
  let candidates: number[] = [];
  let strictCandidates = 0;
  let effective = 0;
  for (let li = 0; li < levels.length; li++) {
    const w = levels[li] as number;
    // Excluded when the distance falls inside the last w consumed pairs: d < w.
    const pass: number[] = [];
    for (let u = 0; u < unplayed.length; u++) if ((wordDistance[u] as number) >= w) pass.push(unplayed[u] as number);
    if (li === 0) strictCandidates = pass.length;
    if (pass.length > 0) {
      candidates = pass;
      effective = w;
      break;
    }
  }
  const relaxed = effective < (levels[0] as number);

  // 4 + 5. Weights.
  const weights = new Array<number>(candidates.length);
  const recentCats = new Map<string, number>();
  const catFloor = last - config.categoryWindowGames;
  for (const e of history.events) if (e.sequence > catFloor) recentCats.set(e.category, (recentCats.get(e.category) ?? 0) + 1);
  const catPool = new Map<string, number>();
  for (const i of candidates) {
    const c = idx.categories[i] as string;
    catPool.set(c, (catPool.get(c) ?? 0) + 1);
  }
  const avgPool = candidates.length / catPool.size;
  let conceptPenalized = 0;
  for (let j = 0; j < candidates.length; j++) {
    const i = candidates[j] as number;
    let weight = 1;

    let newest = -1;
    const cids = idx.conceptKeyIds[i] as Int32Array;
    for (let c = 0; c < cids.length; c++) {
      const s = lastConceptSeq[cids[c] as number] as number;
      if (s > newest) newest = s;
    }
    if (newest >= 0) {
      const d = last - newest;
      if (d < config.conceptWindowGames) {
        const m = Math.max(
          MIN_CONCEPT_MULTIPLIER,
          1 - config.conceptPenaltyStrength * (1 - d / config.conceptWindowGames),
        );
        weight *= m;
        conceptPenalized++;
      }
    }

    const cat = idx.categories[i] as string;
    weight *= 1 / (1 + (recentCats.get(cat) ?? 0));
    const norm = Math.sqrt(avgPool) / Math.sqrt(catPool.get(cat) as number);
    weight *= Math.min(4, Math.max(0.25, norm));
    weights[j] = weight;
  }

  // 6. Weighted random pick (never argmax).
  const chosen = pickWeighted(rng, candidates, weights);
  return {
    ok: true,
    pairId: idx.ids[chosen] as string,
    diagnostics: diag({
      eligibleAfterFilters: eligible.length,
      unplayed: unplayed.length,
      strictCandidates,
      effectiveWordCooldown: effective,
      relaxed,
      conceptPenalized,
    }),
  };
}
