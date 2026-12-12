import { describe, expect, it } from 'vitest';
import { DedupeIndex } from '../../src/words/dedupe';
import { pairId } from '../../src/words/pairKey';
import { isTrivialVariant, wordKeys } from '../../src/words/variants';
import type { WordPair } from '../../src/words/types';

function mk(a: string, b: string): WordPair {
  return { id: pairId(a, b), wordA: a, wordB: b, category: 'General', difficulty: 'unrated', conceptTags: [], libraryIds: ['x'], addedAt: '' };
}
const idx = (...pairs: [string, string][]) => new DedupeIndex(pairs.map(([a, b]) => mk(a, b)));

describe('wordKeys / isTrivialVariant', () => {
  it('folds hyphen/space/none', () => {
    const k = new Set(wordKeys('Ice-cream'));
    expect(wordKeys('ice cream').some((x) => k.has(x))).toBe(true);
    expect(isTrivialVariant('icecream', 'ice cream')).toBe(true);
  });
  it('handles plurals and aliases', () => {
    expect(isTrivialVariant('Cats', 'Cat')).toBe(true);
    expect(isTrivialVariant('Aeroplane', 'Airplane')).toBe(true);
    expect(isTrivialVariant('Colour', 'color')).toBe(true);
    expect(isTrivialVariant('Doughnut', 'Donut')).toBe(true);
    expect(isTrivialVariant('Berries', 'Berry')).toBe(true);
  });
  it('leaves exceptions alone', () => {
    expect(isTrivialVariant('glasses', 'glass')).toBe(false);
    expect(isTrivialVariant('glasses', 'sunglasses')).toBe(false);
    expect(isTrivialVariant('chips', 'chip')).toBe(false);
    expect(isTrivialVariant('news', 'new')).toBe(false);
    expect(isTrivialVariant('bus', 'bu')).toBe(false);
  });
  it('does not fuzzy-match short or different real words', () => {
    for (const [a, b] of [['coffee', 'toffee'], ['cat', 'bat'], ['hinge', 'tinge'], ['C', 'C++'], ['pasta', 'paste'], ['bear', 'beer'], ['Tinder', 'Tender']] as const) {
      expect(isTrivialVariant(a, b), `${a}/${b}`).toBe(false);
    }
  });
  it('fuzzy-matches long single words with one typo', () => {
    expect(isTrivialVariant('chocolate', 'chocolatte')).toBe(true);
    expect(isTrivialVariant('refrigerator', 'refrigerater')).toBe(true);
    expect(isTrivialVariant('chocolate', 'chocolaet')).toBe(true); // transposition
  });
});

describe('DedupeIndex', () => {
  const index = idx(['Cat', 'Dog'], ['Aeroplane', 'Helicopter'], ['Ice cream', 'Gelato'], ['Tinder', 'Hinge'], ['Coffee', 'Tea']);

  it('finds exact duplicates in either order', () => {
    expect(index.check('dog', ' CAT ').kind).toBe('exact');
  });
  it('finds near duplicates', () => {
    expect(index.check('Cats', 'Dogs').kind).toBe('near');
    expect(index.check('Dogs', 'Cat').kind).toBe('near');
    expect(index.check('Airplane', 'Helicopter').kind).toBe('near');
    expect(index.check('Ice-cream', 'Gelato').kind).toBe('near');
  });
  it('requires both sides, not a single shared word', () => {
    expect(index.check('Coffee', 'Espresso').kind).toBe('none');
    expect(index.check('Tea', 'Matcha').kind).toBe('none');
    expect(index.check('Tinder', 'Bumble').kind).toBe('none');
    expect(index.check('Tinder', 'Tender').kind).toBe('none');
    expect(index.check('bear', 'beer').kind).toBe('none');
  });
  it('add updates incrementally', () => {
    const i = idx();
    expect(i.check('Pizza', 'Burger').kind).toBe('none');
    i.add(mk('Pizza', 'Burger'));
    expect(i.check('Burgers', 'Pizzas').kind).toBe('near');
    expect(i.size).toBe(1);
  });
  it('reports the matched pair id', () => {
    const r = index.check('Cats', 'Dogs');
    expect(r.kind === 'near' && r.pairId).toBe(pairId('Cat', 'Dog'));
  });
});

describe('DedupeIndex performance', () => {
  it('indexes 50k pairs and checks 10k more quickly', () => {
    const letters = 'abcdefghijklmnopqrstuvwxyz';
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000);
    const word = () => {
      let w = '';
      const n = 5 + Math.floor(rnd() * 8);
      for (let i = 0; i < n; i++) w += letters[Math.floor(rnd() * 26)];
      return w;
    };
    const pairs: WordPair[] = [];
    for (let i = 0; i < 50_000; i++) pairs.push(mk(`${word()}`, `${word()}`));
    const t0 = performance.now();
    const index = new DedupeIndex(pairs);
    const t1 = performance.now();
    let near = 0;
    for (let i = 0; i < 10_000; i++) {
      const r = i % 10 === 0 ? index.check((pairs[i] as WordPair).wordA + 's', (pairs[i] as WordPair).wordB) : index.check(word(), word());
      if (r.kind !== 'none') near++;
    }
    const t2 = performance.now();
    console.warn(`dedupe perf: build 50k = ${(t1 - t0).toFixed(0)} ms, 10k checks = ${(t2 - t1).toFixed(0)} ms`);
    expect(near).toBeGreaterThanOrEqual(800);
    expect(t2 - t0).toBeLessThan(3000);
  });
});
