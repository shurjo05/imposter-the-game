import { conceptKeys } from '../words/concepts';
import { normalizeCategory, normalizeWord } from '../words/normalize';
import { libraryStats } from '../words/bank';
import type { LibraryStats } from '../words/bank';
import { wordKeys } from '../words/variants';
import type { WordBank, WordPair } from '../words/types';
import type { PlayHistory, PlayedEvent } from './types';

export const HISTORY_SCHEMA_VERSION = 1;

export function createEmptyHistory(): PlayHistory {
  return { schemaVersion: HISTORY_SCHEMA_VERSION, nextSequence: 0, events: [], resets: [] };
}

export type PlayedPairInput = Pick<WordPair, 'id' | 'wordA' | 'wordB' | 'category' | 'difficulty' | 'conceptTags'>;

export interface RecordPlayedParams {
  gameId: string;
  pair: PlayedPairInput;
  now: string | Date;
}

export interface RecordPlayedResult {
  history: PlayHistory;
  event: PlayedEvent;
  alreadyRecorded: boolean;
}

/** Build the event for a pair (without a sequence). Exposed for simulations and tests. */
export function buildEvent(gameId: string, pair: PlayedPairInput, sequence: number, now: string | Date): PlayedEvent {
  const keys = new Set<string>([...wordKeys(pair.wordA), ...wordKeys(pair.wordB)]);
  return {
    gameId,
    pairId: pair.id,
    sequence,
    normalizedWords: [normalizeWord(pair.wordA), normalizeWord(pair.wordB)],
    wordKeys: [...keys],
    conceptKeys: conceptKeys(pair),
    category: normalizeCategory(pair.category),
    difficulty: pair.difficulty,
    playedAt: typeof now === 'string' ? now : now.toISOString(),
  };
}

/** Idempotent per gameId: a second call returns the unchanged history. */
export function recordPlayed(history: PlayHistory, params: RecordPlayedParams): RecordPlayedResult {
  const existing = history.events.find((e) => e.gameId === params.gameId);
  if (existing) return { history, event: existing, alreadyRecorded: true };
  const event = buildEvent(params.gameId, params.pair, history.nextSequence, params.now);
  return {
    history: { ...history, nextSequence: history.nextSequence + 1, events: [...history.events, event] },
    event,
    alreadyRecorded: false,
  };
}

/** Played pair ids; an event under an old id also blocks the id it aliases to. */
export function playedPairIds(history: PlayHistory, idAliases: Readonly<Record<string, string>> = {}): Set<string> {
  const out = new Set<string>();
  for (const e of history.events) {
    out.add(e.pairId);
    const current = idAliases[e.pairId];
    if (current) out.add(current);
  }
  return out;
}

export type ResetScope = 'all' | { categories: string[] };

/** Removes matching events. nextSequence is preserved and never decreases. */
export function resetHistory(history: PlayHistory, scope: ResetScope, now: string | Date): PlayHistory {
  const at = typeof now === 'string' ? now : now.toISOString();
  let kept: PlayedEvent[];
  let recordedScope: ResetScope;
  if (scope === 'all') {
    kept = [];
    recordedScope = 'all';
  } else {
    const cats = new Set(scope.categories.map(normalizeCategory));
    kept = history.events.filter((e) => !cats.has(e.category));
    recordedScope = { categories: [...cats] };
  }
  return {
    ...history,
    events: kept,
    resets: [...history.resets, { at, scope: recordedScope, removedEvents: history.events.length - kept.length }],
  };
}

export interface CategoryCount {
  key: string;
  label: string;
  total: number;
  played: number;
  unplayed: number;
}

export interface HistoryStats {
  total: number;
  played: number;
  unplayed: number;
  categories: CategoryCount[];
  libraries: LibraryStats[];
}

export function historyStats(bank: WordBank, history: PlayHistory): HistoryStats {
  const played = playedPairIds(history, bank.idAliases);
  const cats = new Map<string, CategoryCount>();
  let playedCount = 0;
  for (const p of bank.pairs) {
    const key = normalizeCategory(p.category);
    let c = cats.get(key);
    if (!c) cats.set(key, (c = { key, label: p.category, total: 0, played: 0, unplayed: 0 }));
    c.total++;
    if (played.has(p.id)) {
      c.played++;
      playedCount++;
    } else c.unplayed++;
  }
  return {
    total: bank.pairs.length,
    played: playedCount,
    unplayed: bank.pairs.length - playedCount,
    categories: [...cats.values()].sort((a, b) => a.key.localeCompare(b.key)),
    libraries: libraryStats(bank, played),
  };
}

export function serializeHistory(history: PlayHistory): string {
  return JSON.stringify(history);
}

/** Parse and structurally validate persisted history. Throws on unusable data. */
export function deserializeHistory(text: string): PlayHistory {
  const raw: unknown = JSON.parse(text);
  if (typeof raw !== 'object' || raw === null) throw new Error('History: not an object');
  const h = raw as Partial<PlayHistory>;
  if (h.schemaVersion !== HISTORY_SCHEMA_VERSION) throw new Error('History: unsupported schema version');
  if (typeof h.nextSequence !== 'number' || !Array.isArray(h.events) || !Array.isArray(h.resets)) {
    throw new Error('History: malformed');
  }
  return { schemaVersion: h.schemaVersion, nextSequence: h.nextSequence, events: h.events, resets: h.resets };
}
