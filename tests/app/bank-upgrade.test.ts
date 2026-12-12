import { expect, it } from 'vitest';
import { bankSchema } from '../../src/app/documents';

it('loads a saved word bank from before multi-library pairs', () => {
  const legacy = {
    schemaVersion: 1, normalizationVersion: 1, idAliases: {},
    libraries: [{ id: 'imp_1', name: 'Mine', provenance: 'imported', source: 's', license: 'l', bundled: false, createdAt: 'x' }],
    pairs: [{ id: 'p_1', wordA: 'Cat', wordB: 'Dog', category: 'Animals', difficulty: 'easy', conceptTags: [], libraryId: 'imp_1', addedAt: 'x' }],
  };
  const bank = bankSchema.parse(legacy);
  expect(bank.pairs[0]).toMatchObject({ libraryIds: ['imp_1'] });
  expect(bank.pairs[0]).not.toHaveProperty('libraryId');
});
