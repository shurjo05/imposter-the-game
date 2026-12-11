import { describe, expect, it } from 'vitest';
import { seededRng } from '../../src/core/rng';
import { createEmptyHistory } from '../../src/selection/history';
import { selectPair } from '../../src/selection/select';
import { allFilters, bankOf, mk } from './util';

describe('per-library topic exclusion', () => {
  const bank = bankOf([
    mk('Samosa', 'Kachori', 'Desi culture', 'easy', 'masjv'),
    mk('Garba', 'Bhangra', 'Desi culture', 'easy', 'originals'),
    mk('Beach', 'Lake', 'Places', 'easy', 'masjv'),
  ]);

  it('hides a topic only inside the library it was switched off in', () => {
    const filters = allFilters(bank, { excludedTopics: { masjv: ['Desi culture'] } });
    const picked = new Set<string>();
    const rng = seededRng(7);
    for (let i = 0; i < 300; i++) {
      const r = selectPair({ bank, history: createEmptyHistory(), filters, rng });
      if (r.ok) picked.add(r.pairId);
    }
    expect(picked.has(bank.pairs[0]!.id)).toBe(false); // masjv desi excluded
    expect(picked.has(bank.pairs[1]!.id)).toBe(true); // originals desi still allowed
    expect(picked.has(bank.pairs[2]!.id)).toBe(true);
  });

  it('reports empty_pool when every remaining topic is switched off', () => {
    const filters = allFilters(bank, {
      libraryIds: ['masjv'],
      excludedTopics: { masjv: ['desi-culture', 'places'] },
    });
    const r = selectPair({ bank, history: createEmptyHistory(), filters, rng: seededRng(1) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('empty_pool');
  });
});
