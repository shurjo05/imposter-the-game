import { z } from 'zod';
import { ImportError, MAX_IMPORT_RECORDS } from './errors';
import type { RawPairRecord } from '../words/types';

export type ParsedRecord = { ok: true; record: RawPairRecord } | { ok: false; detail: string };

const recordSchema = z.object({
  word_a: z.unknown().optional(),
  word_b: z.unknown().optional(),
  category: z.unknown().optional(),
  difficulty: z.unknown().optional(),
  concept_tags: z.unknown().optional(),
  library: z.unknown().optional(),
});

const rootSchema = z.union([
  z.array(z.unknown()),
  z.object({ pairs: z.array(z.unknown()) }),
]);

/** Parse JSON text: a root array of records, or { pairs: [...] } (also the export shape). */
export function parseJson(text: string): ParsedRecord[] {
  let data: unknown;
  try {
    data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (e) {
    throw new ImportError('invalid_json', `Not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const root = rootSchema.safeParse(data);
  if (!root.success) {
    throw new ImportError(
      'invalid_structure',
      'JSON must be an array of records or an object with a "pairs" array.',
    );
  }
  const items = Array.isArray(root.data) ? root.data : root.data.pairs;
  if (items.length > MAX_IMPORT_RECORDS) {
    throw new ImportError('too_many_records', `Too many records (max ${MAX_IMPORT_RECORDS}).`);
  }
  return items.map((item): ParsedRecord => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return { ok: false, detail: 'Record is not an object.' };
    }
    const r = recordSchema.safeParse(item);
    if (!r.success) return { ok: false, detail: 'Record has an invalid shape.' };
    return { ok: true, record: r.data };
  });
}
