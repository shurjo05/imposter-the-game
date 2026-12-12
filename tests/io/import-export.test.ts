import { describe, expect, it } from 'vitest';
import { ImportError } from '../../src/io/errors';
import { exportCsv, exportJson } from '../../src/io/exporter';
import { importPairs } from '../../src/io/importer';
import type { ImportParams } from '../../src/io/importer';
import { createEmptyBank, removeLibrary } from '../../src/words/bank';
import { pairId } from '../../src/words/pairKey';
import type { WordBank } from '../../src/words/types';

const NOW = '2025-06-01T12:00:00.000Z';
function run(text: string, format: 'csv' | 'json', extra: Partial<ImportParams> = {}) {
  return importPairs({ bank: createEmptyBank(), fileName: 'test.' + format, text, format, playedPairIds: new Set(), now: NOW, ...extra });
}
const invariant = (r: ReturnType<typeof run>['report']) =>
  expect(r.accepted + r.linked + r.exactDuplicates + r.nearDuplicates + r.invalid).toBe(r.totalRecords);

describe('CSV import', () => {
  it('handles BOM, CRLF, quoted commas, escaped quotes, blank lines, case-insensitive headers', () => {
    const csv = '﻿ Word_A ,WORD_B,Category,Difficulty,Concept_Tags\r\n' +
      '"Salt, fine","Say ""hi""",Food & drinks,EASY,a;b\r\n\r\n' +
      'Cat,Dog,,weird,\r\n   \r\n';
    const { bank, report } = run(csv, 'csv');
    expect(report.totalRecords).toBe(2);
    expect(report.accepted).toBe(2);
    invariant(report);
    const [p1, p2] = bank.pairs;
    expect(p1).toMatchObject({ wordA: 'Salt, fine', wordB: 'Say "hi"', category: 'Food & drinks', difficulty: 'easy', conceptTags: ['a', 'b'] });
    expect(p2).toMatchObject({ category: 'General', difficulty: 'unrated', conceptTags: [] });
  });
  it('handles CR-only line endings', () => {
    expect(run('word_a,word_b\rCat,Dog\rSun,Moon', 'csv').report.accepted).toBe(2);
  });
  it('rejects a file without word_a/word_b headers', () => {
    const bank = createEmptyBank();
    expect(() => importPairs({ bank, fileName: 'x.csv', text: 'a,b\n1,2', format: 'csv', playedPairIds: new Set(), now: NOW })).toThrow(ImportError);
    try {
      run('word_a,category\nCat,x', 'csv');
    } catch (e) {
      expect((e as ImportError).code).toBe('missing_columns');
      expect((e as ImportError).message).toContain('word_b');
    }
  });
  it('reports invalid rows individually', () => {
    const { report } = run('word_a,word_b\nCat,\n,Dog\nSame,same\n' + 'x'.repeat(81) + ',y\nOk,Fine', 'csv');
    expect(report.accepted).toBe(1);
    expect(report.invalid).toBe(4);
    expect(report.skipped.map((s) => s.reason)).toEqual(['missing_word', 'missing_word', 'identical_words', 'word_too_long']);
    invariant(report);
  });
});

describe('JSON import', () => {
  const recs = [{ word_a: 'Cat', word_b: 'Dog', category: 'Animals', difficulty: 'Hard', concept_tags: ['pets', 'x y'] }, { word_a: 'Sun', word_b: 'Moon' }];
  it('accepts a root array and a {pairs} object', () => {
    expect(run(JSON.stringify(recs), 'json').report.accepted).toBe(2);
    const r = run(JSON.stringify({ version: 1, libraries: [], pairs: recs }), 'json');
    expect(r.report.accepted).toBe(2);
    expect(r.bank.pairs[0]).toMatchObject({ difficulty: 'hard', conceptTags: ['pets', 'x-y'] });
  });
  it('reports malformed and non-string records without crashing', () => {
    const data = [{ word_a: 'Cat', word_b: 'Dog' }, 42, null, 'str', [1], { word_a: 5, word_b: 'x' }, { word_a: 'A', word_b: 'B', concept_tags: 7 }, { word_a: 'Good', word_b: 'Fine' }];
    const { report } = run(JSON.stringify(data), 'json');
    expect(report.totalRecords).toBe(8);
    expect(report.accepted).toBe(2);
    expect(report.invalid).toBe(6);
    invariant(report);
  });
  it('rejects totally invalid JSON and leaves the bank unchanged', () => {
    const bank = createEmptyBank();
    const before = JSON.stringify(bank);
    for (const text of ['{nope', '"str"', '{"foo":1}']) {
      expect(() => importPairs({ bank, fileName: 'a.json', text, format: 'json', playedPairIds: new Set(), now: NOW })).toThrow(ImportError);
    }
    expect(JSON.stringify(bank)).toBe(before);
  });
});

describe('import rules', () => {
  const base = 'word_a,word_b,category\nCat,Dog,Animals\nTinder,Hinge,Apps\n';
  it('creates an imported library and never mutates input', () => {
    const bank = createEmptyBank();
    const snap = JSON.stringify(bank);
    const { bank: out, report } = importPairs({ bank, fileName: 'my words.csv', text: base, format: 'csv', playedPairIds: new Set(), now: NOW });
    expect(JSON.stringify(bank)).toBe(snap);
    expect(out.libraries).toHaveLength(1);
    expect(out.libraries[0]).toMatchObject({ name: 'my words', provenance: 'imported', bundled: false });
    expect(out.libraries[0]?.id).toMatch(/^imp_[0-9a-f]{12}$/);
    expect(report.libraryId).toBe(out.libraries[0]?.id);
    expect(report.bankSizeAfter).toBe(2);
  });
  it('uses libraryName when given', () => {
    expect(run(base, 'csv', { libraryName: 'Custom' }).bank.libraries[0]?.name).toBe('Custom');
  });
  it('re-importing the same file makes a second library sharing the stored pairs', () => {
    const first = run(base, 'csv');
    const second = importPairs({ bank: first.bank, fileName: 'again.csv', text: base, format: 'csv', playedPairIds: new Set(), now: NOW });
    expect(second.report.accepted).toBe(0);
    expect(second.report.linked).toBe(2);
    expect(second.report.libraryId).not.toBeNull();
    expect(second.bank.pairs).toHaveLength(first.bank.pairs.length); // stored once
    expect(second.bank.libraries).toHaveLength(first.bank.libraries.length + 1);
    for (const p of second.bank.pairs) expect(p.libraryIds).toHaveLength(2);
    invariant(second.report);
  });
  it('removing one of two libraries keeps the shared pairs; removing both drops them', () => {
    const first = run(base, 'csv');
    const second = importPairs({ bank: first.bank, fileName: 'again.csv', text: base, format: 'csv', playedPairIds: new Set(), now: NOW });
    const a = first.report.libraryId!, b = second.report.libraryId!;
    const one = removeLibrary(second.bank, a);
    expect(one.pairs).toHaveLength(first.bank.pairs.length);
    expect(one.pairs.every((p) => p.libraryIds.join() === b)).toBe(true);
    expect(removeLibrary(one, b).pairs).toHaveLength(0);
  });
  it('detects duplicates within the file (exact and near)', () => {
    const { report } = run('word_a,word_b\nCat,Dog\nDog,Cat\nCats,Dogs\nTinder,Bumble\nTinder,Tender\n', 'csv');
    expect(report.accepted).toBe(3);
    expect(report.skipped.map((s) => s.reason)).toEqual(['exact_duplicate_in_file', 'near_duplicate_in_file']);
    invariant(report);
  });
  it('detects near duplicates against the bank and keeps existing records', () => {
    const first = run('word_a,word_b,category\nCat,Dog,Animals\n', 'csv');
    const second = importPairs({ bank: first.bank, fileName: 'b.csv', text: 'word_a,word_b,category\nCats,Dogs,Other\n', format: 'csv', playedPairIds: new Set(), now: NOW });
    expect(second.report.linked).toBe(1);
    expect(second.report.skipped).toEqual([]);
    expect(second.bank.pairs).toHaveLength(1);
    expect(second.bank.pairs[0]?.category).toBe('Animals');
    expect(second.bank.pairs[0]?.libraryIds).toEqual([first.report.libraryId, second.report.libraryId]);
  });
  it('does not re-add a played pair, even if removed from the bank', () => {
    const played = new Set([pairId('Cat', 'Dog')]);
    const { report, bank } = run('word_a,word_b\nDog,Cat\nSun,Moon\n', 'csv', { playedPairIds: played });
    expect(report.accepted).toBe(1);
    expect(report.exactDuplicates).toBe(1);
    expect(report.skipped[0]?.reason).toBe('previously_played');
    expect(bank.pairs.map((p) => p.wordA)).toEqual(['Sun']);
    invariant(report);
  });
  it('blocks near-duplicates of played pairs when word keys are supplied', () => {
    const keys = [['cat', 'dog']];
    const { report } = run('word_a,word_b\nCats,Dogs\nCat,Tiger\n', 'csv', { playedWordKeySets: keys });
    expect(report.accepted).toBe(1);
    expect(report.nearDuplicates).toBe(1);
    expect(report.skipped[0]?.reason).toBe('previously_played');
    invariant(report);
  });
  it('accepts no pairs -> no library, bank unchanged', () => {
    const bank = createEmptyBank();
    const r = importPairs({ bank, fileName: 'e.csv', text: 'word_a,word_b\n', format: 'csv', playedPairIds: new Set(), now: NOW });
    expect(r.bank).toBe(bank);
    expect(r.report.libraryId).toBeNull();
  });
  it('enforces size limits', () => {
    const big = 'word_a,word_b\n' + 'abcdefghij,klmnopqrst\n'.repeat(300_000);
    let err: unknown;
    try { run(big, 'csv'); } catch (e) { err = e; }
    expect((err as ImportError).code).toBe('file_too_large');
    const many = 'word_a,word_b\n' + Array.from({ length: 50_001 }, (_, i) => `a${i},b${i}`).join('\n');
    try { run(many, 'csv'); } catch (e) { err = e; }
    expect((err as ImportError).code).toBe('too_many_records');
    const manyJson = JSON.stringify(Array.from({ length: 50_001 }, (_, i) => ({ word_a: `a${i}`, word_b: `b${i}` })));
    try { run(manyJson, 'json'); } catch (e) { err = e; }
    expect((err as ImportError).code).toBe('too_many_records');
  });
  it('accepts exactly 50,000 records', () => {
    const text = 'word_a,word_b\n' + Array.from({ length: 50_000 }, (_, i) => `a${i}x,b${i}y`).join('\n');
    const r = run(text, 'csv');
    expect(r.report.totalRecords).toBe(50_000);
    invariant(r.report);
  });
});

describe('export', () => {
  const source = run(
    'word_a,word_b,category,difficulty,concept_tags\n"Salt, fine","Say ""hi""",Food & drinks,hard,a;b\nCat,Dog,Animals,easy,\n',
    'csv',
    { libraryName: 'Mine' },
  );
  const bank: WordBank = source.bank;
  it('CSV has the expected columns, no BOM, and quotes properly', () => {
    const csv = exportCsv(bank);
    expect(csv.charCodeAt(0)).not.toBe(0xfeff);
    expect(csv.split('\r\n')[0]).toBe('word_a,word_b,category,difficulty,concept_tags,library');
    expect(csv).toContain('"Salt, fine","Say ""hi"""');
  });
  it('JSON has the envelope and no sessions/history', () => {
    const j = JSON.parse(exportJson(bank)) as Record<string, unknown>;
    expect(j.format).toBe('undercover-wordbank');
    expect(j.version).toBe(1);
    expect(Object.keys(j).sort()).toEqual(['format', 'pairs', 'version']);
    expect(Array.isArray(j.pairs)).toBe(true);
  });
  it('libraryIds filters', () => {
    expect(JSON.parse(exportJson(bank, { libraryIds: ['nope'] })).pairs).toHaveLength(0);
    expect(JSON.parse(exportJson(bank, { libraryIds: [bank.libraries[0]?.id ?? ''] })).pairs).toHaveLength(2);
  });
  for (const format of ['csv', 'json'] as const) {
    it(`round trips as 100% exact duplicates (${format})`, () => {
      const text = format === 'csv' ? exportCsv(bank) : exportJson(bank);
      const r = importPairs({ bank, fileName: `rt.${format}`, text, format, playedPairIds: new Set(), now: NOW });
      expect(r.report.accepted).toBe(0);
      expect(r.report.linked).toBe(2);
      expect(r.report.exactDuplicates + r.report.nearDuplicates).toBe(0);
      // and into an empty bank, it reproduces the same pairs
      const fresh = importPairs({ bank: createEmptyBank(), fileName: `rt.${format}`, text, format, playedPairIds: new Set(), now: NOW });
      expect(fresh.bank.pairs.map((p) => [p.id, p.category, p.difficulty, p.conceptTags])).toEqual(
        bank.pairs.map((p) => [p.id, p.category, p.difficulty, p.conceptTags]),
      );
    });
  }
});
