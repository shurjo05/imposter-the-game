import { parseCsv } from './csv';
import { ImportError, MAX_IMPORT_BYTES, MAX_IMPORT_RECORDS } from './errors';
import { parseJson } from './json';
import type { ParsedRecord } from './json';
import { DedupeIndex } from '../words/dedupe';
import { displayCategory, normalizeCategory, normalizeWord } from '../words/normalize';
import { pairId, sha256Hex } from '../words/pairKey';
import { keysIntersect, wordKeys } from '../words/variants';
import { DIFFICULTIES } from '../words/types';
import type {
  Difficulty,
  ImportReport,
  RawPairRecord,
  SkippedRecord,
  SkipReason,
  WordBank,
  WordLibrary,
  WordPair,
} from '../words/types';

export const MAX_WORD_LENGTH = 80;

export interface ImportParams {
  bank: WordBank;
  fileName: string;
  text: string;
  format: 'csv' | 'json';
  playedPairIds: ReadonlySet<string>;
  /** Flat word-key lists of played pairs (PlayedEvent.wordKeys); enables near-duplicate-of-played checks. */
  playedWordKeySets?: ReadonlyArray<ReadonlySet<string> | readonly string[]>;
  now: string | Date;
  libraryName?: string;
}

export interface ImportResult {
  bank: WordBank;
  report: ImportReport;
}

const INVALID_REASONS = new Set<SkipReason>([
  'missing_word',
  'identical_words',
  'word_too_long',
  'invalid_field',
  'malformed_row',
]);

type WordResult = { ok: true; value: string } | { ok: false; reason: SkipReason; detail: string };

function readWord(raw: unknown, label: string): WordResult {
  if (raw === undefined || raw === null) return { ok: false, reason: 'missing_word', detail: `${label} is missing` };
  if (typeof raw !== 'string') return { ok: false, reason: 'invalid_field', detail: `${label} must be text` };
  const value = raw.trim();
  if (!normalizeWord(value)) return { ok: false, reason: 'missing_word', detail: `${label} is empty` };
  if (value.length > MAX_WORD_LENGTH) {
    return { ok: false, reason: 'word_too_long', detail: `${label} is longer than ${MAX_WORD_LENGTH} characters` };
  }
  return { ok: true, value };
}

function readDifficulty(raw: unknown): Difficulty {
  if (typeof raw !== 'string') return 'unrated';
  const d = raw.trim().toLowerCase();
  return (DIFFICULTIES as readonly string[]).includes(d) ? (d as Difficulty) : 'unrated';
}

function readTags(raw: unknown): string[] | null {
  if (raw === undefined || raw === null || raw === '') return [];
  let parts: unknown[];
  if (typeof raw === 'string') parts = raw.split(';');
  else if (Array.isArray(raw)) parts = raw;
  else return null;
  const out: string[] = [];
  for (const p of parts) {
    if (typeof p !== 'string') return null;
    const tag = normalizeCategory(p);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

function stripExtension(name: string): string {
  const base = name.replace(/^.*[\\/]/, '');
  const dot = base.lastIndexOf('.');
  return (dot > 0 ? base.slice(0, dot) : base).trim();
}

/** Pure import: returns a new bank and a report; never mutates the input bank. */
export function importPairs(params: ImportParams): ImportResult {
  const { bank, fileName, text, format, playedPairIds, playedWordKeySets } = params;
  const now = typeof params.now === 'string' ? params.now : params.now.toISOString();

  if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) {
    throw new ImportError('file_too_large', 'File is larger than 5 MB.');
  }
  const records: ParsedRecord[] = format === 'csv' ? parseCsv(text) : parseJson(text);
  if (records.length > MAX_IMPORT_RECORDS) {
    throw new ImportError('too_many_records', `Too many records (max ${MAX_IMPORT_RECORDS}).`);
  }

  const libraryId = 'imp_' + sha256Hex(`${fileName}|${now}`).slice(0, 12);
  const index = new DedupeIndex(bank.pairs);
  const fileIds = new Set<string>();

  // Played-pair key sets, indexed by key for fast near-duplicate lookup.
  const playedSets = (playedWordKeySets ?? []).map((s) => new Set(s));
  const playedByKey = new Map<string, number[]>();
  playedSets.forEach((set, i) => {
    for (const k of set) {
      const list = playedByKey.get(k);
      if (list) list.push(i);
      else playedByKey.set(k, [i]);
    }
  });
  const nearPlayed = (ka: string[], kb: string[]): boolean => {
    if (keysIntersect(ka, kb)) return false;
    for (const k of ka) {
      for (const i of playedByKey.get(k) ?? []) {
        const set = playedSets[i];
        if (set && kb.some((x) => set.has(x))) return true;
      }
    }
    return false;
  };

  const skipped: SkippedRecord[] = [];
  const accepted: WordPair[] = [];
  /** Pairs already in the bank that this file also contains; they join the new library. */
  const linkedIds = new Set<string>();
  let exact = 0;
  let near = 0;
  let invalid = 0;
  const skip = (index1: number, reason: SkipReason, detail: string, matchedPairId?: string, asExact = false): void => {
    const rec: SkippedRecord = { index: index1, reason, detail };
    if (matchedPairId) rec.matchedPairId = matchedPairId;
    skipped.push(rec);
    if (INVALID_REASONS.has(reason)) invalid++;
    else if (asExact || reason === 'exact_duplicate_in_file' || reason === 'exact_duplicate_in_bank') exact++;
    else near++;
  };

  records.forEach((parsed, i) => {
    const n = i + 1;
    if (!parsed.ok) return skip(n, 'malformed_row', parsed.detail);
    const r: RawPairRecord = parsed.record;
    const a = readWord(r.word_a, 'word_a');
    if (!a.ok) return skip(n, a.reason, a.detail);
    const b = readWord(r.word_b, 'word_b');
    if (!b.ok) return skip(n, b.reason, b.detail);
    if (normalizeWord(a.value) === normalizeWord(b.value)) {
      return skip(n, 'identical_words', 'word_a and word_b are the same word');
    }
    if (r.category !== undefined && r.category !== null && typeof r.category !== 'string') {
      return skip(n, 'invalid_field', 'category must be text');
    }
    const tags = readTags(r.concept_tags);
    if (tags === null) return skip(n, 'invalid_field', 'concept_tags must be text separated by semicolons');

    const id = pairId(a.value, b.value);
    const check = index.check(a.value, b.value);
    if (check.kind !== 'none' && fileIds.has(check.pairId)) {
      return check.kind === 'exact'
        ? skip(n, 'exact_duplicate_in_file', 'Pair appears earlier in this file', check.pairId)
        : skip(n, 'near_duplicate_in_file', 'Nearly identical to a pair earlier in this file', check.pairId);
    }
    if (check.kind !== 'none') {
      // Already in the bank (exact or near): keep the stored pair, its id and its history, and add it to this library.
      linkedIds.add(check.pairId);
      fileIds.add(check.pairId);
      return;
    }
    if (playedPairIds.has(id)) return skip(n, 'previously_played', 'Pair was already played', id, true);
    if (playedByKey.size > 0 && nearPlayed(wordKeys(a.value), wordKeys(b.value))) {
      return skip(n, 'previously_played', 'Nearly identical to a played pair');
    }

    const category = typeof r.category === 'string' ? displayCategory(r.category) : '';
    const pair: WordPair = {
      id,
      wordA: a.value,
      wordB: b.value,
      category: category || 'General',
      difficulty: readDifficulty(r.difficulty),
      conceptTags: tags,
      libraryIds: [libraryId],
      addedAt: now,
    };
    accepted.push(pair);
    fileIds.add(id);
    index.add(pair);
  });

  const report: ImportReport = {
    fileName,
    format,
    totalRecords: records.length,
    accepted: accepted.length,
    linked: linkedIds.size,
    exactDuplicates: exact,
    nearDuplicates: near,
    invalid,
    skipped,
    libraryId: accepted.length + linkedIds.size > 0 ? libraryId : null,
    bankSizeAfter: bank.pairs.length + accepted.length,
  };
  if (accepted.length + linkedIds.size === 0) return { bank, report };

  const library: WordLibrary = {
    id: libraryId,
    name: params.libraryName?.trim() || stripExtension(fileName) || 'Imported words',
    provenance: 'imported',
    source: `Imported from ${fileName}`,
    license: 'User-provided',
    bundled: false,
    createdAt: now,
  };
  return {
    bank: {
      ...bank,
      libraries: [...bank.libraries, library],
      pairs: [
        ...bank.pairs.map((p) => (linkedIds.has(p.id) ? { ...p, libraryIds: [...p.libraryIds, libraryId] } : p)),
        ...accepted,
      ],
    },
    report,
  };
}
