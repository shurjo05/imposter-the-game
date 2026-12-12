import { NORMALIZATION_VERSION, normalizeCategory } from './normalize';
import type { WordBank, WordLibrary, WordPair } from './types';

export const WORDBANK_SCHEMA_VERSION = 1;

export const BUNDLED_LIBRARIES: readonly WordLibrary[] = [
  {
    id: 'masjv',
    name: 'Community Classics',
    provenance: 'verified',
    source: 'MASJV/undercover-game',
    license: 'MIT',
    bundled: true,
    createdAt: '2025-01-01T00:00:00.000Z',
  },
  {
    id: 'originals',
    name: 'Undercover Originals',
    provenance: 'generated',
    source: 'Generated for this project',
    license: 'MIT (this project)',
    bundled: true,
    createdAt: '2025-01-01T00:00:00.000Z',
  },
];

export function createEmptyBank(): WordBank {
  return {
    schemaVersion: WORDBANK_SCHEMA_VERSION,
    normalizationVersion: NORMALIZATION_VERSION,
    libraries: [],
    pairs: [],
    idAliases: {},
  };
}


/**
 * Merge a freshly bundled bank into the user's bank on app update. Adds new
 * bundled libraries and pairs; never removes or overwrites existing pairs or
 * their ids. A pair present in both moves to the higher-priority bundled
 * library (verified > generated > imported).
 */
export function mergeBundled(bank: WordBank, bundled: WordBank): WordBank {
  const libraries = bank.libraries.map((l) => ({ ...l }));
  const libById = new Map(libraries.map((l) => [l.id, l]));
  for (const lib of bundled.libraries) {
    if (!libById.has(lib.id)) {
      const copy = { ...lib };
      libraries.push(copy);
      libById.set(copy.id, copy);
    }
  }
  const pairs = bank.pairs.map((p) => ({ ...p, conceptTags: [...p.conceptTags], libraryIds: [...p.libraryIds] }));
  const byId = new Map(pairs.map((p) => [p.id, p]));
  for (const inc of bundled.pairs) {
    const existing = byId.get(inc.id);
    if (!existing) {
      const copy = { ...inc, conceptTags: [...inc.conceptTags], libraryIds: [...inc.libraryIds] };
      pairs.push(copy);
      byId.set(copy.id, copy);
      continue;
    }
    // Already stored: the bundled library gains it too; existing memberships stay.
    for (const lib of inc.libraryIds) if (!existing.libraryIds.includes(lib)) existing.libraryIds.push(lib);
  }
  return {
    schemaVersion: WORDBANK_SCHEMA_VERSION,
    normalizationVersion: bank.normalizationVersion,
    libraries,
    pairs,
    idAliases: { ...bundled.idAliases, ...bank.idAliases },
  };
}

export interface CategoryStats {
  key: string;
  label: string;
  total: number;
  played: number;
  unplayed: number;
}

export interface LibraryStats {
  libraryId: string;
  total: number;
  played: number;
  unplayed: number;
  categories: CategoryStats[];
}

export function libraryStats(bank: WordBank, playedPairIds: ReadonlySet<string>): LibraryStats[] {
  const stats = new Map<string, LibraryStats & { cats: Map<string, CategoryStats> }>();
  for (const lib of bank.libraries) {
    stats.set(lib.id, { libraryId: lib.id, total: 0, played: 0, unplayed: 0, categories: [], cats: new Map() });
  }
  for (const p of bank.pairs) {
    const isPlayed = playedPairIds.has(p.id);
    const key = normalizeCategory(p.category);
    for (const libraryId of p.libraryIds) {
      const s = stats.get(libraryId);
      if (!s) continue;
      let c = s.cats.get(key);
      if (!c) s.cats.set(key, (c = { key, label: p.category, total: 0, played: 0, unplayed: 0 }));
      for (const t of [s, c]) {
        t.total++;
        if (isPlayed) t.played++;
        else t.unplayed++;
      }
    }
  }
  return [...stats.values()].map(({ cats, ...rest }) => ({
    ...rest,
    categories: [...cats.values()].sort((a, b) => a.key.localeCompare(b.key)),
  }));
}

/** Remove an imported library. Its pairs go too, unless another library still contains them. Bundled libraries cannot be removed. */
export function removeLibrary(bank: WordBank, libraryId: string): WordBank {
  const lib = bank.libraries.find((l) => l.id === libraryId);
  if (!lib) throw new Error(`Unknown library: ${libraryId}`);
  if (lib.bundled) throw new Error('Bundled libraries cannot be removed');
  return {
    ...bank,
    libraries: bank.libraries.filter((l) => l.id !== libraryId),
    pairs: bank.pairs
      .map((p: WordPair) => (p.libraryIds.includes(libraryId) ? { ...p, libraryIds: p.libraryIds.filter((l) => l !== libraryId) } : p))
      .filter((p) => p.libraryIds.length > 0),
  };
}

/** Older banks stored one `libraryId` per pair; newer ones store `libraryIds`. */
export function upgradePairLibraries<T extends object>(pair: T): T {
  const p = pair as T & { libraryId?: unknown; libraryIds?: unknown };
  if (Array.isArray(p.libraryIds) || typeof p.libraryId !== 'string') return pair;
  const { libraryId, ...rest } = p;
  return { ...rest, libraryIds: [libraryId] } as T;
}
