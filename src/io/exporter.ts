import type { WordBank, WordPair } from '../words/types';

export interface ExportOptions {
  /** Restrict to these libraries; default is every library. */
  libraryIds?: readonly string[];
}

export const EXPORT_COLUMNS = ['word_a', 'word_b', 'category', 'difficulty', 'concept_tags', 'library'] as const;

interface ExportRow {
  word_a: string;
  word_b: string;
  category: string;
  difficulty: string;
  concept_tags: string[];
  library: string;
}

function rows(bank: WordBank, opts: ExportOptions): ExportRow[] {
  const names = new Map(bank.libraries.map((l) => [l.id, l.name]));
  const allowed = opts.libraryIds ? new Set(opts.libraryIds) : null;
  return bank.pairs
    .filter((p: WordPair) => !allowed || p.libraryIds.some((l) => allowed.has(l)))
    .map((p) => ({
      word_a: p.wordA,
      word_b: p.wordB,
      category: p.category,
      difficulty: p.difficulty,
      concept_tags: p.conceptTags,
      library: p.libraryIds.filter((l) => !allowed || allowed.has(l)).map((l) => names.get(l) ?? l).join('; '),
    }));
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) || value !== value.trim() ? `"${value.replace(/"/g, '""')}"` : value;
}

/** RFC 4180 CSV (CRLF line endings), UTF-8 without BOM. */
export function exportCsv(bank: WordBank, opts: ExportOptions = {}): string {
  const lines = [EXPORT_COLUMNS.join(',')];
  for (const r of rows(bank, opts)) {
    lines.push(
      [r.word_a, r.word_b, r.category, r.difficulty, r.concept_tags.join(';'), r.library].map(csvField).join(','),
    );
  }
  return lines.join('\r\n') + '\r\n';
}

export function exportJson(bank: WordBank, opts: ExportOptions = {}): string {
  return JSON.stringify({ format: 'undercover-wordbank', version: 1, pairs: rows(bank, opts) }, null, 2);
}
