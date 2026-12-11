#!/usr/bin/env node
// Version management. Single source of truth: package.json "version".
// Android versionName = version; versionCode is computed identically in android/app/build.gradle.
//   node scripts/version.mjs check [--tag vX.Y.Z]   validate version (and tag mapping)
//   node scripts/version.mjs set X.Y.Z[-rc.N]        update package.json + package-lock.json
//   node scripts/version.mjs code [X.Y.Z]             print versionCode
import { readFileSync, writeFileSync } from 'node:fs';

const RE = /^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.(\d+))?$/;

export function versionCode(v) {
  const m = RE.exec(v);
  if (!m) throw new Error(`Unsupported version '${v}' (expected X.Y.Z or X.Y.Z-alpha|beta|rc.N)`);
  const [, major, minor, patch, kind, n] = m;
  if (+minor > 99 || +patch > 99) throw new Error('minor/patch must be <= 99');
  let pre = 99;
  if (kind) {
    if (+n < 1 || +n > 29) throw new Error('Pre-release number must be 1..29');
    pre = kind === 'alpha' ? +n : kind === 'beta' ? 30 + +n : 60 + +n;
  }
  return +major * 1_000_000 + +minor * 10_000 + +patch * 100 + pre;
}

function readPkg() {
  return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
}

const [, , cmd, ...rest] = process.argv;
if (cmd === 'check') {
  const v = readPkg().version;
  const code = versionCode(v);
  const tagIdx = rest.indexOf('--tag');
  if (tagIdx >= 0) {
    const tag = (rest[tagIdx + 1] ?? '').replace(/^refs\/tags\//, '');
    if (tag !== `v${v}`) {
      console.error(`Tag '${tag}' does not match package.json version 'v${v}'. Run: npm run version:set -- ${tag.replace(/^v/, '')}`);
      process.exit(1);
    }
  }
  console.log(`version ${v} -> versionCode ${code}`);
} else if (cmd === 'set') {
  const v = rest[0];
  if (!v) throw new Error('usage: version.mjs set X.Y.Z');
  versionCode(v);
  for (const f of ['../package.json', '../package-lock.json']) {
    const url = new URL(f, import.meta.url);
    const j = JSON.parse(readFileSync(url, 'utf8'));
    j.version = v;
    if (j.packages?.['']) j.packages[''].version = v;
    writeFileSync(url, JSON.stringify(j, null, 2) + '\n');
  }
  console.log(`set version ${v} (versionCode ${versionCode(v)})`);
} else if (cmd === 'code') {
  console.log(versionCode(rest[0] ?? readPkg().version));
} else if (cmd !== undefined) {
  console.error('unknown command');
  process.exit(2);
}
