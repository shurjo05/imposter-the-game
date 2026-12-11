import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importPairs } from '../../src/io/importer';
import { createEmptyBank } from '../../src/words/bank';

describe('sample files', () => {
  for (const format of ['csv', 'json'] as const) {
    it(`samples/sample-pairs.${format} imports fully`, () => {
      const text = readFileSync(`samples/sample-pairs.${format}`, 'utf8');
      const { report } = importPairs({ bank: createEmptyBank(), fileName: `sample.${format}`, text, format, playedPairIds: new Set(), now: '2025-01-01T00:00:00.000Z' });
      expect(report.totalRecords).toBe(10);
      expect(report.accepted).toBe(10);
    });
  }
});
