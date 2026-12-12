import { seededRng } from '../core/rng';
import type { Rng } from '../core/rng';
import { importPairs } from '../io/importer';
import { conceptKeys } from '../words/concepts';
import { normalizeCategory } from '../words/normalize';
import { wordKeys } from '../words/variants';
import type { WordBank, WordPair } from '../words/types';
import {
  createEmptyHistory,
  deserializeHistory,
  playedPairIds,
  recordPlayed,
  resetHistory,
  serializeHistory,
} from './history';
import { ADULT_CATEGORY_KEY, buildSelectionIndex, selectPair } from './select';
import type { SelectionIndex } from './select';
import { generateSyntheticBank } from './synthetic';
import { DEFAULT_SELECTION_CONFIG } from './types';
import type { PlayHistory, SelectionConfig, SelectionFilters } from './types';

export interface CategoryRow {
  key: string;
  poolShare: number;
  playedShare: number;
}

export interface ScenarioResult {
  name: string;
  description: string;
  bankSize: number;
  eligible: number;
  games: number;
  exhausted: boolean;
  stopReason: string;
  exactRepeats: number;
  wordReuse: { count: number; minInterval: number | null; avgInterval: number | null };
  conceptOverlapWithin10: number;
  relaxations: { count: number; minEffectiveWindow: number | null };
  categoryDistribution: { sampleGames: number; maxAbsDeviationPct: number; maxStreak: number; rows: CategoryRow[] };
  avgSelectMs: number;
  checks: { name: string; pass: boolean; detail?: string }[];
  pass: boolean;
}

export interface SimulationReport {
  generatedAt: string;
  scenarios: ScenarioResult[];
  pass: boolean;
}

function eligibleIndices(bank: WordBank, filters: SelectionFilters): number[] {
  const libs = new Set(filters.libraryIds);
  const cats = new Set(filters.categories.map(normalizeCategory));
  const out: number[] = [];
  bank.pairs.forEach((p, i) => {
    if (!p.libraryIds.some((l) => libs.has(l))) return;
    const c = normalizeCategory(p.category);
    if (c === ADULT_CATEGORY_KEY) {
      if (!filters.includeAdult || !(cats.size === 0 || cats.has(c))) return;
    } else if (cats.size > 0 && !cats.has(c)) return;
    if (filters.difficulties.length > 0 && !filters.difficulties.includes(p.difficulty)) return;
    out.push(i);
  });
  return out;
}

export function defaultFilters(bank: WordBank, categories: string[] = []): SelectionFilters {
  return { categories, difficulties: [], libraryIds: bank.libraries.map((l) => l.id), includeAdult: false };
}

/** One deterministic play-through with measurements. */
export class SimRun {
  history: PlayHistory = createEmptyHistory();
  bank: WordBank;
  filters: SelectionFilters;
  readonly config: SelectionConfig;
  readonly rng: Rng;
  readonly picks: string[] = [];
  games = 0;
  exactRepeats = 0;
  stopReason = 'not-stopped';
  private index: SelectionIndex;
  private byId = new Map<string, WordPair>();
  private seen = new Set<string>();
  private lastWord = new Map<string, number>();
  private reuseCount = 0;
  private intervalSum = 0;
  private minInterval = Infinity;
  private recentConcepts: Set<string>[] = [];
  private conceptOverlap = 0;
  private relaxCount = 0;
  private minEffective = Infinity;
  private selectMs = 0;
  private selectCalls = 0;
  private catCounts = new Map<string, number>();
  private sampleGames: number;
  private sampleCounts = new Map<string, number>();
  private sampled = 0;
  private streak = 0;
  private maxStreak = 0;
  private lastCat = '';
  private poolCats = new Map<string, number>();

  constructor(bank: WordBank, filters: SelectionFilters, seed: number, config: SelectionConfig = DEFAULT_SELECTION_CONFIG) {
    this.bank = bank;
    this.filters = filters;
    this.config = config;
    this.rng = seededRng(seed);
    this.index = buildSelectionIndex(bank);
    this.indexBank();
    this.sampleGames = Math.max(1, Math.floor(eligibleIndices(bank, filters).length / 4));
    for (const i of eligibleIndices(bank, filters)) {
      const c = normalizeCategory((bank.pairs[i] as WordPair).category);
      this.poolCats.set(c, (this.poolCats.get(c) ?? 0) + 1);
    }
  }

  private indexBank(): void {
    this.byId = new Map(this.bank.pairs.map((p) => [p.id, p]));
  }

  setBank(bank: WordBank): void {
    this.bank = bank;
    this.index = buildSelectionIndex(bank);
    this.indexBank();
  }

  /** Called after a category reset: those pairs may legitimately repeat. */
  forgetCategories(keys: string[]): void {
    const ks = new Set(keys);
    for (const id of [...this.seen]) {
      const p = this.byId.get(id);
      if (p && ks.has(normalizeCategory(p.category))) this.seen.delete(id);
    }
  }

  /** Play up to maxGames; returns the stop reason ('limit' or a selection failure reason). */
  play(maxGames: number, restartEvery = 0): string {
    for (let n = 0; n < maxGames; n++) {
      const t0 = performance.now();
      const res = selectPair({
        bank: this.bank,
        history: this.history,
        filters: this.filters,
        config: this.config,
        rng: this.rng,
        index: this.index,
      });
      this.selectMs += performance.now() - t0;
      this.selectCalls++;
      if (!res.ok) return (this.stopReason = res.reason);
      const pair = this.byId.get(res.pairId);
      if (!pair) throw new Error('simulation: selected unknown pair');
      this.measure(pair, res.diagnostics.relaxed, res.diagnostics.effectiveWordCooldown);
      const rec = recordPlayed(this.history, { gameId: `g${this.games}`, pair, now: '2026-01-01T00:00:00.000Z' });
      this.history = rec.history;
      this.games++;
      if (restartEvery > 0 && this.games % restartEvery === 0) {
        this.history = deserializeHistory(serializeHistory(this.history));
      }
    }
    return (this.stopReason = 'limit');
  }

  private measure(pair: WordPair, relaxed: boolean, effective: number): void {
    if (this.seen.has(pair.id)) this.exactRepeats++;
    this.seen.add(pair.id);
    this.picks.push(pair.id);
    if (relaxed) {
      this.relaxCount++;
      if (effective < this.minEffective) this.minEffective = effective;
    }
    for (const w of [pair.wordA, pair.wordB]) {
      const keys = wordKeys(w);
      let prev = -1;
      for (const k of keys) {
        const g = this.lastWord.get(k);
        if (g !== undefined && g > prev) prev = g;
      }
      if (prev >= 0) {
        const interval = this.games - prev;
        this.reuseCount++;
        this.intervalSum += interval;
        if (interval < this.minInterval) this.minInterval = interval;
      }
      for (const k of keys) this.lastWord.set(k, this.games);
    }
    const concepts = new Set(conceptKeys(pair));
    if (this.recentConcepts.some((s) => [...concepts].some((k) => s.has(k)))) this.conceptOverlap++;
    this.recentConcepts.push(concepts);
    if (this.recentConcepts.length > 10) this.recentConcepts.shift();

    const cat = normalizeCategory(pair.category);
    this.catCounts.set(cat, (this.catCounts.get(cat) ?? 0) + 1);
    if (this.sampled < this.sampleGames) {
      this.sampled++;
      this.sampleCounts.set(cat, (this.sampleCounts.get(cat) ?? 0) + 1);
    }
    this.streak = cat === this.lastCat ? this.streak + 1 : 1;
    this.lastCat = cat;
    if (this.streak > this.maxStreak) this.maxStreak = this.streak;
  }

  get avgSelectMsSoFar(): number {
    return this.selectCalls ? this.selectMs / this.selectCalls : 0;
  }

  result(name: string, description: string, checks: ScenarioResult['checks'] = []): ScenarioResult {
    const poolTotal = [...this.poolCats.values()].reduce((a, b) => a + b, 0) || 1;
    const rows: CategoryRow[] = [...this.poolCats.entries()]
      .map(([key, n]) => ({
        key,
        poolShare: n / poolTotal,
        playedShare: (this.sampleCounts.get(key) ?? 0) / Math.max(1, this.sampled),
      }))
      .sort((a, b) => b.poolShare - a.poolShare);
    const maxDev = rows.reduce((m, r) => Math.max(m, Math.abs(r.poolShare - r.playedShare)), 0);
    const all: ScenarioResult['checks'] = [
      { name: 'zero exact repeats', pass: this.exactRepeats === 0, detail: String(this.exactRepeats) },
      ...checks,
    ];
    return {
      name,
      description,
      bankSize: this.bank.pairs.length,
      eligible: eligibleIndices(this.bank, this.filters).length,
      games: this.games,
      exhausted: this.stopReason === 'exhausted',
      stopReason: this.stopReason,
      exactRepeats: this.exactRepeats,
      wordReuse: {
        count: this.reuseCount,
        minInterval: this.reuseCount ? this.minInterval : null,
        avgInterval: this.reuseCount ? this.intervalSum / this.reuseCount : null,
      },
      conceptOverlapWithin10: this.conceptOverlap,
      relaxations: { count: this.relaxCount, minEffectiveWindow: this.relaxCount ? this.minEffective : null },
      categoryDistribution: { sampleGames: this.sampled, maxAbsDeviationPct: maxDev * 100, maxStreak: this.maxStreak, rows },
      avgSelectMs: this.avgSelectMsSoFar,
      checks: all,
      pass: all.every((c) => c.pass),
    };
  }
}

export interface SimulationInput {
  /** Bank for scenario (a); when absent a synthetic 3,000-pair bank is generated. */
  representativeBank?: WordBank;
}

function csvEscape(s: string): string {
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows: { a: string; b: string; category: string }[]): string {
  return ['word_a,word_b,category,difficulty,concept_tags', ...rows.map((r) => `${csvEscape(r.a)},${csvEscape(r.b)},${csvEscape(r.category)},easy,`)].join('\n');
}

export function runSimulation(input: SimulationInput = {}): SimulationReport {
  const scenarios: ScenarioResult[] = [];

  // (a) representative bank, until exhaustion.
  {
    const bank = input.representativeBank ?? generateSyntheticBank({ pairs: 3000, seed: 11 });
    const run = new SimRun(bank, defaultFilters(bank), 101);
    run.play(Math.min(bank.pairs.length + 1, 6000));
    scenarios.push(
      run.result('a-representative', input.representativeBank ? 'bundled word bank, all non-adult categories' : 'synthetic 3,000-pair bank, all non-adult categories'),
    );
  }

  // (b) skewed categories.
  {
    const bank = generateSyntheticBank({
      pairs: 3000,
      seed: 12,
      categories: [
        { name: 'Huge', share: 70 },
        { name: 'Medium one', share: 14 },
        { name: 'Medium two', share: 8 },
        { name: 'Medium three', share: 6 },
        { name: 'Tiny', share: 2 },
      ],
    });
    const run = new SimRun(bank, defaultFilters(bank), 102);
    run.play(1500);
    const tiny = run.result('b-skewed', 'one category 70% of pairs, another 2%; 1,500 games');
    scenarios.push(tiny);
  }

  // (c) small pool until exhaustion.
  {
    const bank = generateSyntheticBank({
      pairs: 400,
      seed: 13,
      categories: [
        { name: 'Pool', share: 40 },
        { name: 'Other', share: 360 },
      ],
    });
    const run = new SimRun(bank, defaultFilters(bank, ['pool']), 103);
    const reason = run.play(200);
    scenarios.push(
      run.result('c-small-pool', 'one category, 40 pairs, play to exhaustion', [
        { name: 'exhausted after exactly 40 games', pass: reason === 'exhausted' && run.games === 40, detail: `${run.games}` },
      ]),
    );
  }

  // (d) large bank.
  {
    const bank = generateSyntheticBank({ pairs: 50_000, seed: 14 });
    const run = new SimRun(bank, defaultFilters(bank), 104);
    run.play(400);
    scenarios.push(
      run.result('d-large-50k', '50,000 synthetic pairs; 400 games', [
        { name: 'avg selection < 50 ms', pass: run.avgSelectMsSoFar < 50 },
      ]),
    );
  }

  // (e) import mid-run.
  {
    const bank = generateSyntheticBank({ pairs: 1000, seed: 15 });
    const run = new SimRun(bank, defaultFilters(bank), 105);
    run.play(200);
    const playedIds = playedPairIds(run.history, bank.idAliases);
    const playedPairs = bank.pairs.filter((p) => playedIds.has(p.id));
    const unplayedPairs = bank.pairs.filter((p) => !playedIds.has(p.id));
    const fresh = generateSyntheticBank({ pairs: 150, seed: 99, wordOffset: 200_000 }).pairs;
    const rows = [
      ...fresh.map((p) => ({ a: p.wordA, b: p.wordB, category: p.category })),
      ...unplayedPairs.slice(0, 30).map((p) => ({ a: p.wordA, b: p.wordB, category: p.category })),
      ...playedPairs.slice(0, 40).map((p) => ({ a: p.wordB, b: p.wordA, category: p.category })),
      ...playedPairs.slice(40, 60).map((p) => ({ a: p.wordA + 's', b: p.wordB, category: p.category })),
    ];
    const text = toCsv(rows);
    const keySets = run.history.events.map((e) => e.wordKeys);
    const params = { text, format: 'csv' as const, playedPairIds: playedIds, playedWordKeySets: keySets, now: '2026-01-02T00:00:00.000Z' };
    const first = importPairs({ ...params, bank, fileName: 'mid-run.csv' });
    const acceptedIds = new Set(first.bank.pairs.slice(bank.pairs.length).map((p) => p.id));
    const leaked = [...acceptedIds].filter((id) => playedIds.has(id)).length;
    // Same file into a bank where the played pairs were deleted (as if a library was removed and re-imported).
    const stripped: WordBank = { ...bank, pairs: unplayedPairs };
    const second = importPairs({ ...params, bank: stripped, fileName: 'mid-run-2.csv' });
    const secondAccepted = second.bank.pairs.slice(stripped.pairs.length);
    const leaked2 = secondAccepted.filter((p) => playedIds.has(p.id)).length;
    const prevPlayed = second.report.skipped.filter((s) => s.reason === 'previously_played').length;
    run.setBank(first.bank);
    run.filters = defaultFilters(first.bank);
    run.play(300);
    scenarios.push(
      run.result('e-import-mid-run', 'after 200 games import new + duplicate + played pairs, play 300 more', [
        { name: 'import accepted new pairs', pass: first.report.accepted > 0, detail: `${first.report.accepted}` },
        { name: 'no played pair accepted (full bank)', pass: leaked === 0, detail: String(leaked) },
        { name: 'no played pair accepted (bank without them)', pass: leaked2 === 0, detail: String(leaked2) },
        { name: 'played pairs skipped as previously_played', pass: prevPlayed >= 40, detail: String(prevPlayed) },
      ]),
    );
  }

  // (f) restart every 50 games must match an uninterrupted run exactly.
  {
    const bank = generateSyntheticBank({ pairs: 2000, seed: 16 });
    const a = new SimRun(bank, defaultFilters(bank), 106);
    a.play(600, 50);
    const b = new SimRun(bank, defaultFilters(bank), 106);
    b.play(600, 0);
    const same = a.picks.length === b.picks.length && a.picks.every((id, i) => id === b.picks[i]);
    scenarios.push(
      a.result('f-restart', 'history serialized to JSON and back every 50 games; 600 games', [
        { name: 'identical to uninterrupted run', pass: same },
      ]),
    );
  }

  // (g) partial reset.
  {
    const bank = generateSyntheticBank({ pairs: 3000, seed: 17 });
    const run = new SimRun(bank, defaultFilters(bank), 107);
    run.play(400);
    const target = normalizeCategory('Entertainment');
    const before = playedPairIds(run.history, bank.idAliases);
    const seqBefore = run.history.nextSequence;
    run.history = resetHistory(run.history, { categories: [target] }, '2026-01-03T00:00:00.000Z');
    const after = playedPairIds(run.history, bank.idAliases);
    const catOf = new Map(bank.pairs.map((p) => [p.id, normalizeCategory(p.category)]));
    const freed = [...before].filter((id) => !after.has(id));
    const freedOnlyTarget = freed.length > 0 && freed.every((id) => catOf.get(id) === target);
    const othersKept = [...before].filter((id) => catOf.get(id) !== target).every((id) => after.has(id));
    run.forgetCategories([target]);
    run.play(300);
    scenarios.push(
      run.result('g-partial-reset', 'reset one category after 400 games, then 300 more', [
        { name: 'only the reset category freed', pass: freedOnlyTarget && othersKept, detail: `${freed.length} freed` },
        { name: 'nextSequence preserved', pass: run.history.nextSequence === seqBefore + 300, detail: `${seqBefore}` },
      ]),
    );
  }

  return { generatedAt: new Date().toISOString(), scenarios, pass: scenarios.every((s) => s.pass) };
}
