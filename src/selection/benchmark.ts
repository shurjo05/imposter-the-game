import { seededRng } from '../core/rng';
import { importPairs } from '../io/importer';
import { DedupeIndex } from '../words/dedupe';
import type { WordBank } from '../words/types';
import { createEmptyHistory, recordPlayed } from './history';
import { buildSelectionIndex, selectPair } from './select';
import { generateSyntheticBank } from './synthetic';

export interface BenchEntry {
  name: string;
  medianMs: number;
  runsMs: number[];
}

function time(name: string, fn: () => void, runs = 5): BenchEntry {
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return { name, medianMs: sorted[Math.floor(sorted.length / 2)] as number, runsMs: samples };
}

export function runBenchmarks(): BenchEntry[] {
  const out: BenchEntry[] = [];
  const big = generateSyntheticBank({ pairs: 50_000, seed: 21 });

  const ten = big.pairs.slice(0, 10_000);
  out.push(time('DedupeIndex build, 10k pairs', () => void new DedupeIndex(ten)));
  out.push(time('DedupeIndex build, 50k pairs', () => void new DedupeIndex(big.pairs)));

  const base: WordBank = { ...big, pairs: big.pairs.slice(0, 40_000) };
  const rows = big.pairs.slice(40_000, 50_000);
  const csv = ['word_a,word_b,category,difficulty,concept_tags', ...rows.map((p) => `${p.wordA},${p.wordB},${p.category},${p.difficulty},`)].join('\n');
  let accepted = 0;
  out.push(
    time('import 10k-row CSV into 40k bank', () => {
      accepted = importPairs({
        bank: base,
        fileName: 'bench.csv',
        text: csv,
        format: 'csv',
        playedPairIds: new Set(),
        now: '2026-01-01T00:00:00.000Z',
      }).report.accepted;
    }),
  );
  if (accepted === 0) throw new Error('bench: import accepted nothing');

  out.push(time('buildSelectionIndex, 50k pairs', () => void buildSelectionIndex(big)));

  const index = buildSelectionIndex(big);
  let history = createEmptyHistory();
  for (let i = 0; i < 500; i++) {
    const p = big.pairs[i * 97 % big.pairs.length];
    if (p) history = recordPlayed(history, { gameId: `b${i}`, pair: p, now: '2026-01-01T00:00:00.000Z' }).history;
  }
  const filters = { categories: [], difficulties: [], libraryIds: big.libraries.map((l) => l.id), includeAdult: false };
  const rng = seededRng(5);
  out.push(
    time('selectPair, 50k pairs, 500-event history', () => {
      const r = selectPair({ bank: big, history, filters, rng, index });
      if (!r.ok) throw new Error('bench: selection failed');
    }),
  );
  return out;
}
