import { mkdirSync, writeFileSync } from 'node:fs';
import { runBenchmarks } from '../src/selection/benchmark';

const results = runBenchmarks();
for (const r of results) console.log(`${r.name.padEnd(46)} ${r.medianMs.toFixed(2).padStart(10)} ms (median of ${r.runsMs.length})`);
mkdirSync('reports', { recursive: true });
writeFileSync('reports/bench.json', JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, results }, null, 2));
const select = results.find((r) => r.name.startsWith('selectPair'));
if (select && select.medianMs >= 50) {
  console.error('selectPair exceeded 50 ms');
  process.exit(1);
}
