/** Word bank domain types. See docs in README "Word bank". */

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'unrated'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export type LibraryProvenance = 'verified' | 'generated' | 'imported';

/** A named collection of pairs that can be toggled on/off as a whole. */
export interface WordLibrary {
  /** Stable id, e.g. "masjv", "originals", or "imp_<hex>" for imports. */
  id: string;
  name: string;
  provenance: LibraryProvenance;
  /** Human-readable source / license line shown in the UI. */
  source: string;
  license: string;
  /** Bundled libraries ship with the APK; imported ones come from user files. */
  bundled: boolean;
  createdAt: string; // ISO timestamp
}

/** One playable pair. Immutable identity = `id` (order-independent pair key). */
export interface WordPair {
  /** Stable pair id derived from normalized words: see words/pairKey.ts. */
  id: string;
  /** Original display text, as first ingested. */
  wordA: string;
  wordB: string;
  /** Readable category label (e.g. "Food and drinks"). */
  category: string;
  difficulty: Difficulty;
  /** Optional narrow concept tags, kebab-case. */
  conceptTags: string[];
  /** Every library that contains this pair. A pair is stored once, however many libraries include it. */
  libraryIds: string[];
  addedAt: string; // ISO timestamp
}

/** Raw record shape shared by CSV and JSON import (snake_case like the files). */
export interface RawPairRecord {
  word_a?: unknown;
  word_b?: unknown;
  category?: unknown;
  difficulty?: unknown;
  concept_tags?: unknown;
  library?: unknown;
}

export interface WordBank {
  schemaVersion: number;
  normalizationVersion: number;
  libraries: WordLibrary[];
  pairs: WordPair[];
  /**
   * Pair-id aliases: old id -> current id. Populated when the normalization
   * scheme changes so history recorded under an old id still blocks the pair.
   */
  idAliases: Record<string, string>;
}

export type SkipReason =
  | 'exact_duplicate_in_file'
  | 'exact_duplicate_in_bank'
  | 'near_duplicate_in_file'
  | 'near_duplicate_in_bank'
  | 'previously_played'
  | 'missing_word'
  | 'identical_words'
  | 'word_too_long'
  | 'invalid_field'
  | 'malformed_row';

export interface SkippedRecord {
  /** 1-based row/record index in the source file (CSV: data row, excluding header). */
  index: number;
  reason: SkipReason;
  /** Human-readable detail; may contain words, so the UI hides it until expanded. */
  detail: string;
  /** For duplicates: id of the existing pair it collided with. */
  matchedPairId?: string;
}

export interface ImportReport {
  fileName: string;
  format: 'csv' | 'json';
  totalRecords: number;
  accepted: number;
  exactDuplicates: number;
  nearDuplicates: number;
  invalid: number;
  /** Rows matching a pair already in the bank: kept by adding this library to that pair. */
  linked: number;
  /** accepted + linked + exact + near + invalid === totalRecords (enforced by tests). */
  skipped: SkippedRecord[];
  libraryId: string | null;
  bankSizeAfter: number;
}
