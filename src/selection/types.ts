import type { Difficulty } from '../words/types';

/** One consumed pair. Created when the first real secret word is revealed. */
export interface PlayedEvent {
  gameId: string;
  pairId: string;
  /** Monotonic, never reused, never reset (even after history resets). */
  sequence: number;
  /** Normalized words at time of play (for cooldowns even if the pair is later removed). */
  normalizedWords: [string, string];
  /** Variant/alias keys for both words (see words/variants.ts). */
  wordKeys: string[];
  /** Concept keys (curated groups + tags) at time of play. */
  conceptKeys: string[];
  category: string; // normalized category key
  difficulty: Difficulty;
  playedAt: string; // ISO
}

export interface PlayHistory {
  schemaVersion: number;
  /** Next sequence number to assign. Monotonic across resets. */
  nextSequence: number;
  events: PlayedEvent[];
  /** Pair ids whose played restriction was explicitly reset (kept for audit). */
  resets: { at: string; scope: 'all' | { categories: string[] }; removedEvents: number }[];
}

export interface SelectionFilters {
  /** Normalized category keys; empty = all non-adult categories. */
  categories: string[];
  difficulties: Difficulty[];
  libraryIds: string[];
  includeAdult: boolean;
  /**
   * Topics switched off inside a specific library: libraryId -> normalized category keys.
   * Lets a player keep a library on while hiding e.g. its Desi culture pairs. Optional for
   * backward compatibility with settings saved before this existed.
   */
  excludedTopics?: Record<string, string[]>;
}

export interface SelectionConfig {
  /** Strict individual word cooldown window in played games. Default 25. */
  wordCooldownGames: number;
  /** Concept penalty window in played games. Default 40. */
  conceptWindowGames: number;
  /** Max concept penalty multiplier reduction (0..1). Default 0.85. */
  conceptPenaltyStrength: number;
  /** Category diversity window. Default 6. */
  categoryWindowGames: number;
}

export const DEFAULT_SELECTION_CONFIG: SelectionConfig = {
  wordCooldownGames: 25,
  conceptWindowGames: 40,
  conceptPenaltyStrength: 0.85,
  categoryWindowGames: 6,
};

export interface SelectionDiagnostics {
  eligibleAfterFilters: number;
  unplayed: number;
  strictCandidates: number;
  /** Cooldown window actually used (< configured when relaxed). */
  effectiveWordCooldown: number;
  relaxed: boolean;
  conceptPenalized: number;
}

export type SelectionResult =
  | { ok: true; pairId: string; diagnostics: SelectionDiagnostics }
  | { ok: false; reason: 'no_libraries' | 'empty_pool' | 'exhausted'; diagnostics: SelectionDiagnostics };
