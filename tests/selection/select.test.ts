import { describe, expect, it } from 'vitest';
import { pickOne, seededRng } from '../../src/core/rng';
import { createEmptyHistory, recordPlayed } from '../../src/selection/history';
import { buildSelectionIndex, getSelectionIndex, selectPair } from '../../src/selection/select';
import { DEFAULT_SELECTION_CONFIG } from '../../src/selection/types';
import { generateSyntheticBank, pseudoWord } from '../../src/selection/synthetic';
import { normalizeCategory } from '../../src/words/normalize';
import type { WordBank, WordPair } from '../../src/words/types';
import { allFilters, bankOf, historyWith, mk } from './util';

const NOW = '2026-01-01T00:00:00.000Z';

function picks(bank: WordBank, history = createEmptyHistory(), filters = allFilters(bank), trials = 1, config = DEFAULT_SELECTION_CONFIG): string[] {
  const out: string[] = [];
  for (let s = 0; s < trials; s++) {
    const r = selectPair({ bank, history, filters, config, rng: seededRng(s + 1) });
    if (r.ok) out.push(r.pairId);
  }
  return out;
}

describe('selectPair', () => {
  it('never repeats a pair until the pool is exhausted, then reports exhausted', () => {
    const bank = generateSyntheticBank({ pairs: 120, seed: 3, categories: [{ name: 'A', share: 1 }, { name: 'B', share: 1 }] });
    let history = createEmptyHistory();
    const rng = seededRng(7);
    const seen = new Set<string>();
    for (let i = 0; i < bank.pairs.length; i++) {
      const r = selectPair({ bank, history, filters: allFilters(bank), rng });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(seen.has(r.pairId)).toBe(false);
      seen.add(r.pairId);
      history = recordPlayed(history, { gameId: `g${i}`, pair: bank.pairs.find((p) => p.id === r.pairId) as WordPair, now: NOW }).history;
    }
    expect(seen.size).toBe(bank.pairs.length);
    const done = selectPair({ bank, history, filters: allFilters(bank), rng });
    expect(done).toMatchObject({ ok: false, reason: 'exhausted' });
  });

  it('applies the alias/plural-aware word cooldown after Cat/Dog', () => {
    const banned = [mk('Cat', 'Tiger'), mk('Dog', 'Wolf'), mk('Cats', 'Lions'), mk('Dogs', 'Foxes')];
    const ok = [mk('Pizza', 'Burger'), mk('Sun', 'Moon')];
    const bank = bankOf([...banned, ...ok]);
    const history = historyWith([mk('Cat', 'Dog')]);
    const bannedIds = new Set(banned.map((p) => p.id));
    const got = picks(bank, history, allFilters(bank), 300);
    expect(got).toHaveLength(300);
    expect(got.some((id) => bannedIds.has(id))).toBe(false);
    const r = selectPair({ bank, history, filters: allFilters(bank), rng: seededRng(1) });
    expect(r.ok && r.diagnostics).toMatchObject({ relaxed: false, effectiveWordCooldown: 25, strictCandidates: 2 });
  });

  it('penalizes concept-mates of a recent pair but not unrelated pairs', () => {
    const bank = bankOf([mk('Bumble', 'Grindr'), mk('Pizza', 'Burger')]);
    const history = historyWith([mk('Tinder', 'Hinge')]);
    const got = picks(bank, history, allFilters(bank), 2000);
    const bumble = got.filter((id) => id === bank.pairs[0]!.id).length;
    const pizza = got.length - bumble;
    expect(bumble).toBeLessThan(pizza / 3);
    expect(pizza / got.length).toBeGreaterThan(0.8);
    const r = selectPair({ bank, history, filters: allFilters(bank), rng: seededRng(1) });
    expect(r.ok && r.diagnostics.conceptPenalized).toBe(1);
    // Without any history Pizza/Burger is a fair coin: the penalty is what moves it.
    const fair = picks(bank, createEmptyHistory(), allFilters(bank), 2000).filter((id) => id === bank.pairs[1]!.id).length;
    expect(fair / 2000).toBeGreaterThan(0.43);
    expect(fair / 2000).toBeLessThan(0.57);
  });

  it('concept penalty fades with distance', () => {
    const bank = bankOf([mk('Bumble', 'Grindr'), mk('Pizza', 'Burger')]);
    const filler = Array.from({ length: 40 }, (_, i) => mk(pseudoWord(i * 2), pseudoWord(i * 2 + 1)));
    const history = historyWith([mk('Tinder', 'Hinge'), ...filler]);
    const share = picks(bank, history, allFilters(bank), 1500).filter((id) => id === bank.pairs[0]!.id).length / 1500;
    expect(share).toBeGreaterThan(0.43);
  });

  it('balances categories: fewer long same-category streaks than a uniform pick', () => {
    const mkCat = (cat: string, off: number) => Array.from({ length: 150 }, (_, i) => mk(pseudoWord(off + i * 2), pseudoWord(off + i * 2 + 1), cat));
    const bank = bankOf([...mkCat('Alpha', 0), ...mkCat('Beta', 1000)]);
    const catOf = new Map(bank.pairs.map((p) => [p.id, p.category]));
    const measure = (chooser: (h: ReturnType<typeof createEmptyHistory>, rng: ReturnType<typeof seededRng>) => string): number => {
      const rng = seededRng(42);
      let h = createEmptyHistory();
      let longRuns = 0;
      let run = 0;
      let prev = '';
      for (let i = 0; i < 200; i++) {
        const id = chooser(h, rng);
        const cat = catOf.get(id) as string;
        run = cat === prev ? run + 1 : 1;
        if (run === 4) longRuns++;
        prev = cat;
        h = recordPlayed(h, { gameId: `g${i}`, pair: bank.pairs.find((p) => p.id === id) as WordPair, now: NOW }).history;
      }
      return longRuns;
    };
    const balanced = measure((h, rng) => {
      const r = selectPair({ bank, history: h, filters: allFilters(bank), rng });
      if (!r.ok) throw new Error('selection failed');
      return r.pairId;
    });
    const uniform = measure((h, rng) => {
      const played = new Set(h.events.map((e) => e.pairId));
      return pickOne(rng, bank.pairs.filter((p) => !played.has(p.id))).id;
    });
    expect(balanced).toBeLessThan(uniform);
  });

  it('respects category, difficulty, library and adult filters', () => {
    const pairs = [
      mk('Pizza', 'Burger', 'Food', 'easy', 'originals'),
      mk('Rice', 'Bread', 'Food', 'hard', 'masjv'),
      mk('Paris', 'London', 'Places', 'easy', 'originals'),
      mk('Spicy', 'Mild', 'Adult humor', 'easy', 'originals'),
    ];
    const bank = bankOf(pairs);
    const id = (i: number): string => (pairs[i] as WordPair).id;
    const set = (f: Parameters<typeof allFilters>[1]): Set<string> => new Set(picks(bank, createEmptyHistory(), allFilters(bank, f), 200));
    expect(set({})).toEqual(new Set([id(0), id(1), id(2)]));
    expect(set({ categories: ['places'] })).toEqual(new Set([id(2)]));
    expect(set({ categories: ['Food'] })).toEqual(new Set([id(0), id(1)]));
    expect(set({ difficulties: ['hard'] })).toEqual(new Set([id(1)]));
    expect(set({ libraryIds: ['masjv'] })).toEqual(new Set([id(1)]));
    expect(set({ includeAdult: true })).toEqual(new Set([id(0), id(1), id(2), id(3)]));
    expect(set({ includeAdult: true, categories: ['adult-humor'] })).toEqual(new Set([id(3)]));
    expect(set({ includeAdult: true, categories: ['food'] })).toEqual(new Set([id(0), id(1)]));
    expect(set({ includeAdult: false, categories: ['adult-humor'] })).toEqual(new Set());
  });

  it('reports no_libraries and empty_pool', () => {
    const bank = bankOf([mk('Pizza', 'Burger', 'Food')]);
    const rng = seededRng(1);
    expect(selectPair({ bank, history: createEmptyHistory(), filters: allFilters(bank, { libraryIds: [] }), rng })).toMatchObject({ ok: false, reason: 'no_libraries' });
    expect(selectPair({ bank, history: createEmptyHistory(), filters: allFilters(bank, { categories: ['nope'] }), rng })).toMatchObject({ ok: false, reason: 'empty_pool' });
  });

  it('relaxes the word cooldown when everything is cooling down, never the no-repeat rule', () => {
    const cat = mk('Cat', 'Dog');
    const tiger = mk('Cat', 'Tiger');
    const bank = bankOf([cat, tiger]);
    const history = historyWith([cat]);
    for (let s = 1; s <= 20; s++) {
      const r = selectPair({ bank, history, filters: allFilters(bank), rng: seededRng(s), includeDiagnostics: true });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.pairId).toBe(tiger.id);
      expect(r.diagnostics.relaxed).toBe(true);
      expect(r.diagnostics.strictCandidates).toBe(0);
      expect(r.diagnostics.effectiveWordCooldown).toBe(0);
    }
  });

  it('relaxes progressively to the largest window that leaves candidates', () => {
    const filler = Array.from({ length: 10 }, (_, i) => mk(pseudoWord(i * 2 + 500), pseudoWord(i * 2 + 501)));
    const cat = mk('Cat', 'Dog');
    const tiger = mk('Cat', 'Tiger');
    // Cat was used 10 games ago: blocked at W=25 and 12, free at 6.
    const history = historyWith([cat, ...filler]);
    const bank = bankOf([tiger]);
    const r = selectPair({ bank, history, filters: allFilters(bank), rng: seededRng(1) });
    expect(r.ok && r.diagnostics).toMatchObject({ relaxed: true, effectiveWordCooldown: 6 });
  });

  it('is deterministic for the same seed and index-cache independent', () => {
    const bank = generateSyntheticBank({ pairs: 500, seed: 5 });
    const run = (seed: number, fresh: boolean): string[] => {
      let h = createEmptyHistory();
      const rng = seededRng(seed);
      const out: string[] = [];
      for (let i = 0; i < 60; i++) {
        const r = selectPair({ bank, history: h, filters: allFilters(bank), rng, index: fresh ? buildSelectionIndex(bank) : getSelectionIndex(bank) });
        if (!r.ok) break;
        out.push(r.pairId);
        h = recordPlayed(h, { gameId: `g${i}`, pair: bank.pairs.find((p) => p.id === r.pairId) as WordPair, now: NOW }).history;
      }
      return out;
    };
    expect(run(9, false)).toEqual(run(9, true));
    expect(run(9, false)).not.toEqual(run(10, false));
  });

  it('toggling libraries never makes a played pair eligible', () => {
    const a = mk('Pizza', 'Burger', 'Food', 'easy', 'originals');
    const b = mk('Rice', 'Bread', 'Food', 'easy', 'masjv');
    const bank = bankOf([a, b]);
    const history = historyWith([a]);
    for (const libs of [['originals'], ['masjv'], ['originals', 'masjv'], ['masjv', 'originals']]) {
      const r = selectPair({ bank, history, filters: allFilters(bank, { libraryIds: libs }), rng: seededRng(1) });
      if (libs.includes('masjv')) expect(r.ok && r.pairId).toBe(b.id);
      else expect(r).toMatchObject({ ok: false, reason: 'exhausted' });
    }
  });

  it('continues correctly after a history JSON round trip', () => {
    const bank = generateSyntheticBank({ pairs: 200, seed: 8 });
    let h = createEmptyHistory();
    const rng = seededRng(3);
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const r = selectPair({ bank, history: h, filters: allFilters(bank), rng });
      if (!r.ok) throw new Error('failed');
      expect(seen.has(r.pairId)).toBe(false);
      seen.add(r.pairId);
      h = recordPlayed(h, { gameId: `g${i}`, pair: bank.pairs.find((p) => p.id === r.pairId) as WordPair, now: NOW }).history;
      if (i % 10 === 9) h = JSON.parse(JSON.stringify(h)) as typeof h;
    }
    expect(normalizeCategory('Adult humor')).toBe('adult-humor');
  });

  it('selects from 50k pairs quickly', () => {
    const bank = generateSyntheticBank({ pairs: 50_000, seed: 2 });
    const index = buildSelectionIndex(bank);
    let h = createEmptyHistory();
    for (let i = 0; i < 500; i++) h = recordPlayed(h, { gameId: `g${i}`, pair: bank.pairs[i * 7] as WordPair, now: NOW }).history;
    const rng = seededRng(1);
    selectPair({ bank, history: h, filters: allFilters(bank), rng, index });
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) selectPair({ bank, history: h, filters: allFilters(bank), rng, index });
    expect((performance.now() - t0) / 5).toBeLessThan(50);
  });
});
