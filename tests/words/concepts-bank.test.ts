import { describe, expect, it } from 'vitest';
import { createEmptyBank, BUNDLED_LIBRARIES, libraryStats, mergeBundled, removeLibrary, WORDBANK_SCHEMA_VERSION } from '../../src/words/bank';
import { CONCEPT_GROUPS, conceptKeys } from '../../src/words/concepts';
import { pairId } from '../../src/words/pairKey';
import type { WordBank, WordPair } from '../../src/words/types';

const mk = (a: string, b: string, libraryId: string, category = 'General', tags: string[] = []): WordPair => ({
  id: pairId(a, b), wordA: a, wordB: b, category, difficulty: 'easy', conceptTags: tags, libraryIds: [libraryId], addedAt: '2025-01-01',
});

describe('concepts', () => {
  it('ships at least 60 narrow groups with several members each', () => {
    const groups = Object.values(CONCEPT_GROUPS);
    expect(groups.length).toBeGreaterThanOrEqual(60);
    for (const g of groups) {
      expect(g.length).toBeGreaterThanOrEqual(3);
      expect(g.length).toBeLessThanOrEqual(20);
    }
  });
  it('Tinder/Hinge and Bumble/Grindr share dating-apps', () => {
    const a = conceptKeys(mk('Tinder', 'Hinge', 'x'));
    const b = conceptKeys(mk('Bumble', 'Grindr', 'x'));
    expect(a).toContain('concept:dating-apps');
    expect(b).toContain('concept:dating-apps');
  });
  it('Pizza/Burger share nothing with dating apps', () => {
    const c = conceptKeys(mk('Pizza', 'Burger', 'x'));
    expect(c).not.toContain('concept:dating-apps');
    const dating = new Set(conceptKeys(mk('Tinder', 'Hinge', 'x')));
    expect(c.some((k) => dating.has(k))).toBe(false);
  });
  it('includes tags and matches plurals', () => {
    const k = conceptKeys(mk('Tinders', 'Spoon', 'x', 'General', ['apps']));
    expect(k).toContain('tag:apps');
    expect(k).toContain('concept:dating-apps');
  });
});

describe('bank', () => {
  it('creates an empty bank', () => {
    const b = createEmptyBank();
    expect(b.schemaVersion).toBe(WORDBANK_SCHEMA_VERSION);
    expect(b.pairs).toEqual([]);
  });
  it('defines bundled libraries', () => {
    expect(BUNDLED_LIBRARIES.map((l) => l.id)).toEqual(['masjv', 'originals']);
    expect(BUNDLED_LIBRARIES.every((l) => l.bundled)).toBe(true);
  });

  const imp = { id: 'imp_1', name: 'Mine', provenance: 'imported' as const, source: 's', license: 'l', bundled: false, createdAt: '' };
  const userBank = (): WordBank => ({
    ...createEmptyBank(),
    libraries: [imp],
    pairs: [mk('Cat', 'Dog', 'imp_1', 'Animals'), mk('Tea', 'Coffee', 'imp_1')],
  });
  const bundled = (): WordBank => ({
    ...createEmptyBank(),
    libraries: [...BUNDLED_LIBRARIES],
    pairs: [mk('Cat', 'Dog', 'masjv'), mk('Sun', 'Moon', 'originals')],
  });

  it('mergeBundled adds new, keeps user pairs, upgrades library priority', () => {
    const user = userBank();
    const snapshot = JSON.stringify(user);
    const merged = mergeBundled(user, bundled());
    expect(JSON.stringify(user)).toBe(snapshot); // pure
    expect(merged.pairs).toHaveLength(3);
    expect(merged.libraries.map((l) => l.id).sort()).toEqual(['imp_1', 'masjv', 'originals']);
    const cat = merged.pairs.find((p) => p.id === pairId('Cat', 'Dog'));
    expect(cat?.libraryIds).toContain('masjv'); // bundled library gains the pair; existing membership kept
    expect(cat?.category).toBe('Animals'); // existing record kept
    expect(merged.pairs.find((p) => p.id === pairId('Tea', 'Coffee'))?.libraryIds).toEqual(['imp_1']);
  });
  it('mergeBundled is idempotent and never downgrades', () => {
    const once = mergeBundled(userBank(), bundled());
    const twice = mergeBundled(once, bundled());
    expect(twice.pairs).toHaveLength(3);
    const b2 = bundled();
    b2.pairs = [mk('Cat', 'Dog', 'originals')];
    expect(mergeBundled(once, b2).pairs.find((p) => p.id === pairId('Cat', 'Dog'))?.libraryIds).toEqual(expect.arrayContaining(['masjv', 'originals']));
  });
  it('libraryStats counts played and categories', () => {
    const stats = libraryStats(userBank(), new Set([pairId('Cat', 'Dog')]));
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ libraryId: 'imp_1', total: 2, played: 1, unplayed: 1 });
    expect(stats[0]?.categories.map((c) => c.key)).toEqual(['animals', 'general']);
  });
  it('removeLibrary only removes imported libraries', () => {
    const removed = removeLibrary(userBank(), 'imp_1');
    expect(removed.pairs).toHaveLength(0);
    expect(removed.libraries).toHaveLength(0);
    expect(() => removeLibrary(mergeBundled(userBank(), bundled()), 'masjv')).toThrow();
    expect(() => removeLibrary(userBank(), 'nope')).toThrow();
  });
});
