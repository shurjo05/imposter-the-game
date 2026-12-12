import { createEmptyBank, BUNDLED_LIBRARIES } from '../../src/words/bank';
import { pairId } from '../../src/words/pairKey';
import { createEmptyHistory, recordPlayed } from '../../src/selection/history';
import type { PlayHistory, SelectionFilters } from '../../src/selection/types';
import type { Difficulty, WordBank, WordPair } from '../../src/words/types';

export const mk = (
  a: string,
  b: string,
  category = 'General',
  difficulty: Difficulty = 'easy',
  libraryId = 'originals',
  conceptTags: string[] = [],
): WordPair => ({
  id: pairId(a, b),
  wordA: a,
  wordB: b,
  category,
  difficulty,
  conceptTags,
  libraryIds: [libraryId],
  addedAt: '2025-01-01T00:00:00.000Z',
});

export function bankOf(pairs: WordPair[]): WordBank {
  return { ...createEmptyBank(), libraries: BUNDLED_LIBRARIES.map((l) => ({ ...l })), pairs };
}

export const allFilters = (bank: WordBank, over: Partial<SelectionFilters> = {}): SelectionFilters => ({
  categories: [],
  difficulties: [],
  libraryIds: bank.libraries.map((l) => l.id),
  includeAdult: false,
  ...over,
});

export function historyWith(pairs: WordPair[]): PlayHistory {
  let h = createEmptyHistory();
  pairs.forEach((p, i) => {
    h = recordPlayed(h, { gameId: `g${i}`, pair: p, now: '2026-01-01T00:00:00.000Z' }).history;
  });
  return h;
}
