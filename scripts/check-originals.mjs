import { readFileSync, readdirSync } from 'node:fs';

const directory = new URL('../data/source/originals/', import.meta.url);
const categories = [
  'General', 'Food and drinks', 'Animals', 'Objects', 'Places', 'Technology',
  'Gaming', 'Movies and television', 'Music', 'Pop culture', 'Sports',
  'Dating and relationships', 'College life', 'Partying', 'Desi culture',
  'Abstract concepts', 'Adult humor',
];
const columns = ['word_a', 'word_b', 'category', 'difficulty', 'concept_tags'];
const difficulties = ['easy', 'medium', 'hard'];
const totals = { easy: 0, medium: 0, hard: 0 };
const pairs = new Map();
const usage = new Map();

function error(message) {
  console.error(message);
  process.exitCode = 1;
}

// A quoted field can contain commas, escaped quotes, and record separators.
function parseCSV(input) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (input[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === ',') {
      row.push(field);
      field = '';
      closed = false;
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      rows.push([...row, field]);
      row = [];
      field = '';
      closed = false;
    } else if (char === '"' && field === '' && !closed) {
      quoted = true;
    } else if (char === '"' || closed) {
      throw new Error(`Invalid quoting in record ${rows.length + 1}`);
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error(`Unclosed quote in record ${rows.length + 1}`);
  if (row.length || field || closed) rows.push([...row, field]);
  return rows;
}

const slug = label => label.toLowerCase().replaceAll(' ', '-');
const filenames = new Set(categories.map(label => slug(label) + '.csv'));
for (const name of readdirSync(directory)) {
  if (/\.csv$/i.test(name) && !filenames.has(name)) error(`Unexpected category file: ${name}`);
}
for (const label of categories) {
  const name = slug(label) + '.csv';
  let rows;
  try {
    const bytes = readFileSync(new URL(name, directory));
    rows = parseCSV(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (err) {
    error(`${name}: ${err.message}`);
    continue;
  }
  const header = rows.shift();
  if (JSON.stringify(header) !== JSON.stringify(columns)) {
    error(`${name}: expected header ${columns.join(',')}`);
    continue;
  }
  const counts = { easy: 0, medium: 0, hard: 0 };
  rows.forEach((row, index) => {
    const where = `${name}, record ${index + 2}`;
    if (row.length !== columns.length) {
      error(`${where}: expected five columns, got ${row.length}`);
      return;
    }
    const [a, b, category, difficulty, tags] = row;
    if (category !== label) error(`${where}: expected category ${label}`);
    if (difficulties.includes(difficulty)) {
      counts[difficulty]++;
      totals[difficulty]++;
    } else {
      error(`${where}: invalid difficulty "${difficulty}"`);
    }
    if (tags && tags.split(';').some(tag => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tag) || filenames.has(tag + '.csv'))) {
      error(`${where}: invalid concept tags "${tags}"`);
    }
    const words = [a, b].map(word => word.trim().toLowerCase());
    const stems = words.map(word => word.replace(/s$/, '')).sort();
    if (words.includes('') || stems[0] === stems[1]) error(`${where}: empty or equivalent words "${a}" / "${b}"`);
    const key = JSON.stringify(stems);
    if (pairs.has(key)) error(`${where}: duplicate "${a}" / "${b}" (first at ${pairs.get(key)})`);
    else pairs.set(key, where);
    for (const word of new Set(words)) {
      if (!usage.has(word)) usage.set(word, []);
      usage.get(word).push(where);
    }
  });
  console.log(`${label}: ${rows.length} (easy ${counts.easy}, medium ${counts.medium}, hard ${counts.hard})`);
}
for (const [word, locations] of usage) {
  if (locations.length > 3) error(`"${word}" used in ${locations.length} pairs: ${locations.join('; ')}`);
}
console.log(`Total: ${totals.easy + totals.medium + totals.hard} (easy ${totals.easy}, medium ${totals.medium}, hard ${totals.hard})`);
