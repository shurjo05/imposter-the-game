import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { runSimulation } from '../src/selection/simulation';
import type { WordBank } from '../src/words/types';

const bankPath = 'src/assets/wordbank.json';
const representativeBank = existsSync(bankPath) ? (JSON.parse(readFileSync(bankPath, 'utf8')) as WordBank) : undefined;
if (representativeBank && !Array.isArray(representativeBank.pairs)) throw new Error(`${bankPath} is not a word bank`);

const report = runSimulation({ representativeBank });

const f = (n: number | null, d = 1): string => (n === null ? '-' : n.toFixed(d));
console.log(
  ['scenario', 'games', 'stop', 'repeats', 'reuse', 'minInt', 'avgInt', 'concept10', 'relax', 'minWin', 'catDev%', 'streak', 'ms/sel']
    .map((h, i) => h.padEnd(i === 0 ? 18 : 9))
    .join(''),
);
for (const s of report.scenarios) {
  const cols = [
    s.name,
    s.games,
    s.stopReason,
    s.exactRepeats,
    s.wordReuse.count,
    f(s.wordReuse.minInterval, 0),
    f(s.wordReuse.avgInterval),
    s.conceptOverlapWithin10,
    s.relaxations.count,
    f(s.relaxations.minEffectiveWindow, 0),
    f(s.categoryDistribution.maxAbsDeviationPct),
    s.categoryDistribution.maxStreak,
    f(s.avgSelectMs, 2),
  ];
  console.log(cols.map((c, i) => String(c).padEnd(i === 0 ? 18 : 9)).join(''));
  for (const c of s.checks) if (!c.pass) console.log(`   FAIL ${s.name}: ${c.name} ${c.detail ?? ''}`);
}
mkdirSync('reports', { recursive: true });
writeFileSync('reports/simulation.json', JSON.stringify(report, null, 2));
console.log(report.pass ? 'simulation: PASS' : 'simulation: FAIL');
process.exit(report.pass ? 0 : 1);
