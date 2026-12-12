/**
 * Development-only dataset preparation. Not part of the runtime bundle.
 *
 *   npm run dataset
 *
 * Reads the vendored sources in data/source/, normalizes, quality-filters and deduplicates them
 * (verified library first), then writes:
 *   - src/assets/wordbank.json   bundled word bank (WordBank shape)
 *   - reports/dataset.json       counts and every dropped record with its reason
 * Output is deterministic for the same inputs.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../src/io/csv';
import { BUNDLED_LIBRARIES, createEmptyBank } from '../src/words/bank';
import { DedupeIndex } from '../src/words/dedupe';
import { displayCategory, normalizeCategory, normalizeWord } from '../src/words/normalize';
import { pairId } from '../src/words/pairKey';
import { isTrivialVariant } from '../src/words/variants';
import { DIFFICULTIES } from '../src/words/types';
import type { Difficulty, WordBank, WordPair } from '../src/words/types';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ADDED_AT = '2026-12-11T00:00:00.000Z'; // fixed so the bundle is reproducible
const MAX_LEN = 40;

interface Candidate {
  wordA: string;
  wordB: string;
  category: string;
  difficulty: Difficulty;
  conceptTags: string[];
  libraryId: string;
  source: string; // e.g. "masjv:indian#3"
}

interface Drop {
  source: string;
  wordA: string;
  wordB: string;
  reason: string;
  matched?: string;
}

// ---------- MASJV ----------
type MasjvFile = Record<string, { displayName: string; pairs: { c: string; m: string }[] }>;

const has = (s: string, list: readonly string[]) => list.some((k) => s.includes(k));
const FOOD = ['pancake', 'waffle', 'hot dog', 'corndog', 'pie', "s'mores", 'marshmallow', 'fries', 'tater', 'bagel', 'croissant', 'mac and cheese', 'potato', 'peanut butter', 'nutella', 'donut', 'cupcake', 'milkshake', 'smoothie', 'wings', 'nuggets', 'bud light', 'coors', 'chipotle', 'taco bell', 'coca-cola', 'dr pepper', 'pepsi', 'eggnog', 'cider', 'five guys', 'shake shack', 'burger', 'pizza', 'mcdonald', 'starbucks', 'dunkin', 'wendy', 'kfc', 'popeyes', 'subway', 'cereal', 'bbq', 'barbecue', 'cheesecake', 'brownie', 'cookie', 'ketchup', 'mustard', 'soda', 'beer', 'whiskey', 'bourbon', 'turkey', 'ham', 'steak', 'chili', 'nachos', 'burrito', 'taco', 'sandwich', 'coffee', 'lemonade', 'gatorade', 'red bull', 'monster'];
const SPORT = ['nfl', 'nba', 'mlb', 'nhl', 'baseball', 'softball', 'football', 'basketball', 'super bowl', 'world series', 'hockey', 'golf', 'nascar', 'wwe', 'ufc', 'soccer', 'tennis', 'march madness', 'olympics', 'lakers', 'yankees', 'cowboys', 'patriots'];
const PLACE = ['city', 'los angeles', 'broadway', 'hollywood', 'world', 'universal', 'canyon', 'yellowstone', 'park', 'square', 'strip', 'route 66', 'highway', 'washington', 'philadelphia', 'miami', 'chicago', 'texas', 'california', 'florida', 'vegas', 'alaska', 'hawaii', 'boston', 'seattle'];
const GAMING = ['pokémon', 'pokemon', 'yu-gi-oh', 'minecraft', 'roblox', 'playstation', 'xbox', 'fortnite', 'pubg', 'gta', 'call of duty', 'mario', 'sonic', 'nintendo', 'zelda', 'among us', 'valorant', 'league of legends', 'fifa', 'tetris', 'pac-man', 'candy crush', 'clash'];
const TECH = ['instagram', 'tiktok', 'youtube', 'twitch', 'spotify', 'apple music', 'netflix', 'disney+', 'chatgpt', 'gemini', 'smartwatch', 'fitness tracker', 'steve jobs', 'bill gates', 'iphone', 'android', 'google', 'microsoft', 'facebook', 'twitter', 'zoom', 'skype', 'ipad', 'kindle', 'airpods', 'headphones', 'wikipedia', 'whatsapp', 'snapchat', 'amazon', 'alexa', 'siri', 'laptop', 'tesla', 'elon', 'reddit', 'linkedin', 'discord', 'telegram', 'uber', 'lyft', 'bluetooth', 'wifi', 'emoji', 'meme'];

function masjvCategory(group: string, a: string, b: string): string {
  const s = `${a} | ${b}`.toLowerCase();
  switch (group) {
    case 'indian':
      return 'Desi culture';
    case 'monuments':
    case 'countries':
    case 'places':
      return 'Places';
    case 'cinema':
      return 'Movies and television';
    case 'popculture':
      if (has(s, GAMING)) return 'Gaming';
      if (has(s, TECH)) return 'Technology';
      return 'Movies and television';
    case 'american':
      if (has(s, SPORT)) return 'Sports';
      if (has(s, FOOD)) return 'Food and drinks';
      if (has(s, TECH)) return 'Technology';
      if (has(s, PLACE)) return 'Places';
      return 'Pop culture';
    default:
      return 'General';
  }
}

function loadMasjv(): Candidate[] {
  const file = JSON.parse(readFileSync(join(ROOT, 'data/source/masjv/words.json'), 'utf8')) as MasjvFile;
  const out: Candidate[] = [];
  for (const [group, entry] of Object.entries(file)) {
    entry.pairs.forEach((p, i) => {
      out.push({
        wordA: String(p.c ?? '').trim(),
        wordB: String(p.m ?? '').trim(),
        category: masjvCategory(group, String(p.c ?? ''), String(p.m ?? '')),
        difficulty: 'unrated',
        conceptTags: [],
        libraryId: 'masjv',
        source: `masjv:${group}#${i + 1}`,
      });
    });
  }
  return out;
}

// ---------- Originals ----------
function loadOriginals(): Candidate[] {
  const dir = join(ROOT, 'data/source/originals');
  if (!existsSync(dir)) return [];
  const out: Candidate[] = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.csv')).sort()) {
    const rows = parseCsv(readFileSync(join(dir, f), 'utf8'));
    rows.forEach((r, i) => {
      if (!r.ok) throw new Error(`${f} row ${i + 1}: ${r.detail}`);
      const rec = r.record as Record<string, unknown>;
      const diff = String(rec['difficulty'] ?? '').trim().toLowerCase();
      out.push({
        wordA: String(rec['word_a'] ?? '').trim(),
        wordB: String(rec['word_b'] ?? '').trim(),
        category: displayCategory(String(rec['category'] ?? '').trim() || 'General'),
        difficulty: (DIFFICULTIES as readonly string[]).includes(diff) ? (diff as Difficulty) : 'unrated',
        conceptTags: String(rec['concept_tags'] ?? '')
          .split(';')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        libraryId: 'originals',
        source: `originals:${f}#${i + 1}`,
      });
    });
  }
  return out;
}

// ---------- Build ----------
function build(): { bank: WordBank; drops: Drop[]; inputCounts: Record<string, number> } {
  const candidates = [...loadMasjv(), ...loadOriginals()]; // verified first = wins dedupe
  const inputCounts: Record<string, number> = {};
  for (const c of candidates) inputCounts[c.libraryId] = (inputCounts[c.libraryId] ?? 0) + 1;

  const bank = createEmptyBank();
  bank.libraries = BUNDLED_LIBRARIES.map((l) => ({ ...l }));
  const index = new DedupeIndex();
  const drops: Drop[] = [];
  const pairs: WordPair[] = [];

  for (const c of candidates) {
    const drop = (reason: string, matched?: string) => drops.push({ source: c.source, wordA: c.wordA, wordB: c.wordB, reason, matched });
    if (!c.wordA || !c.wordB) { drop('missing_word'); continue; }
    if (c.wordA.length > MAX_LEN || c.wordB.length > MAX_LEN) { drop('word_too_long'); continue; }
    if (normalizeWord(c.wordA) === normalizeWord(c.wordB)) { drop('identical_words'); continue; }
    if (isTrivialVariant(c.wordA, c.wordB)) { drop('words_are_trivial_variants'); continue; }
    const hit = index.check(c.wordA, c.wordB);
    if (hit.kind !== 'none') {
      const other = pairs.find((p) => p.id === hit.pairId);
      // Same pair in another library: one stored pair that belongs to both. Within one library it is a real duplicate.
      if (other && !other.libraryIds.includes(c.libraryId)) { other.libraryIds.push(c.libraryId); continue; }
      drop(`${hit.kind}_duplicate`, other ? `${other.wordA} / ${other.wordB} (${other.libraryIds.join(', ')})` : hit.pairId);
      continue;
    }
    const pair: WordPair = {
      id: pairId(c.wordA, c.wordB),
      wordA: c.wordA,
      wordB: c.wordB,
      category: c.category,
      difficulty: c.difficulty,
      conceptTags: c.conceptTags,
      libraryIds: [c.libraryId],
      addedAt: ADDED_AT,
    };
    index.add(pair);
    pairs.push(pair);
  }
  bank.pairs = pairs;
  return { bank, drops, inputCounts };
}

function countBy<T>(items: readonly T[], key: (t: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const it of items) out[key(it)] = (out[key(it)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

const { bank, drops, inputCounts } = build();
mkdirSync(join(ROOT, 'src/assets'), { recursive: true });
mkdirSync(join(ROOT, 'reports'), { recursive: true });
writeFileSync(join(ROOT, 'src/assets/wordbank.json'), JSON.stringify(bank) + '\n');

const report = {
  generatedFrom: { masjv: 'MASJV/undercover-game@f6401081721c74ccc131e551ffeea4f0e0b0fd38', originals: 'data/source/originals/*.csv' },
  inputRecords: inputCounts,
  acceptedTotal: bank.pairs.length,
  acceptedByLibrary: Object.fromEntries(bank.libraries.map((l) => [l.id, bank.pairs.filter((p) => p.libraryIds.includes(l.id)).length])),
  sharedBetweenLibraries: bank.pairs.filter((p) => p.libraryIds.length > 1).length,
  acceptedByLibraryAndCategory: Object.fromEntries(
    bank.libraries.map((l) => [l.id, countBy(bank.pairs.filter((p) => p.libraryIds.includes(l.id)), (p) => displayCategory(p.category))]),
  ),
  acceptedByCategoryKey: countBy(bank.pairs, (p) => normalizeCategory(p.category)),
  acceptedByDifficulty: countBy(bank.pairs, (p) => p.difficulty),
  droppedTotal: drops.length,
  droppedByReason: countBy(drops, (d) => `${d.source.split(':')[0]}:${d.reason}`),
  dropped: drops,
};
writeFileSync(join(ROOT, 'reports/dataset.json'), JSON.stringify(report, null, 2) + '\n');

console.log(`Input: ${JSON.stringify(inputCounts)}`);
console.log(`Accepted: ${bank.pairs.length} ${JSON.stringify(report.acceptedByLibrary)}`);
console.log(`Dropped: ${drops.length} ${JSON.stringify(report.droppedByReason)}`);
console.log('By category:', JSON.stringify(report.acceptedByCategoryKey));
