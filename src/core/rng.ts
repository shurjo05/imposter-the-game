/**
 * Injectable randomness. All game and selection logic takes an `Rng` so tests
 * and simulations are deterministic. Production uses `cryptoRng`.
 */
export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
}

/** Uniform integer in [0, maxExclusive). Rejection-free via float scaling (53-bit floats are ample for n <= 2^32). */
export function randomInt(rng: Rng, maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError(`randomInt: maxExclusive must be a positive integer, got ${maxExclusive}`);
  }
  return Math.floor(rng.next() * maxExclusive);
}

/** Unbiased Fisher–Yates shuffle; returns a new array. */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

export function pickOne<T>(rng: Rng, items: readonly T[]): T {
  if (items.length === 0) throw new RangeError('pickOne: empty list');
  return items[randomInt(rng, items.length)] as T;
}

/** Weighted pick; weights must be finite and >= 0 with a positive sum. */
export function pickWeighted<T>(rng: Rng, items: readonly T[], weights: readonly number[]): T {
  if (items.length === 0 || items.length !== weights.length) throw new RangeError('pickWeighted: bad input');
  let total = 0;
  for (const w of weights) {
    if (!Number.isFinite(w) || w < 0) throw new RangeError('pickWeighted: invalid weight');
    total += w;
  }
  if (total <= 0) return pickOne(rng, items);
  let r = rng.next() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i] as number;
    if (r < 0) return items[i] as T;
  }
  return items[items.length - 1] as T;
}

/** mulberry32: small, fast, deterministic PRNG for tests and simulations. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

/** Cryptographically sourced randomness for real games. */
export const cryptoRng: Rng = {
  next() {
    const buf = new Uint32Array(2);
    globalThis.crypto.getRandomValues(buf);
    // 53 bits of randomness
    return ((buf[0] as number) * 2 ** 21 + ((buf[1] as number) >>> 11)) / 2 ** 53;
  },
};

/** Random identifier (not secret, just unique). */
export function newId(prefix: string): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  let hex = '';
  for (const b of bytes) hex += b.toString(16).padStart(2, '0');
  return `${prefix}_${hex}`;
}
