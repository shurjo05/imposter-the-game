import Papa from 'papaparse';
import { ImportError, MAX_IMPORT_RECORDS } from './errors';
import type { ParsedRecord } from './json';

const EXTRA = '__parsed_extra';

/** Parse CSV text into raw records. Rejects the whole file if word_a/word_b headers are missing. */
export function parseCsv(text: string): ParsedRecord[] {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const result = Papa.parse<Record<string, unknown>>(clean, {
    header: true,
    skipEmptyLines: 'greedy',
    delimiter: ',',
    transformHeader: (h: string) => (h.charCodeAt(0) === 0xfeff ? h.slice(1) : h).trim().toLowerCase(),
  });
  const fatal = result.errors.find((e) => e.type === 'Quotes');
  if (fatal) throw new ImportError('invalid_csv', `CSV is malformed: ${fatal.message}`);
  const fields = result.meta.fields ?? [];
  if (fields.length === 0 && result.data.length === 0) {
    throw new ImportError('empty_file', 'The file is empty.');
  }
  const missing = ['word_a', 'word_b'].filter((c) => !fields.includes(c));
  if (missing.length > 0) {
    throw new ImportError(
      'missing_columns',
      `CSV must have columns word_a and word_b (missing: ${missing.join(', ')}).`,
    );
  }
  if (result.data.length > MAX_IMPORT_RECORDS) {
    throw new ImportError('too_many_records', `Too many records (max ${MAX_IMPORT_RECORDS}).`);
  }
  return result.data.map((row): ParsedRecord => {
    if (EXTRA in row) return { ok: false, detail: 'Row has more fields than the header.' };
    const { word_a, word_b, category, difficulty, concept_tags, library } = row;
    return { ok: true, record: { word_a, word_b, category, difficulty, concept_tags, library } };
  });
}
