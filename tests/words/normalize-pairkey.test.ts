import { describe, expect, it } from 'vitest';
import { displayCategory, normalizeCategory, normalizeWord } from '../../src/words/normalize';
import { pairId, sha256Hex } from '../../src/words/pairKey';

describe('sha256Hex (NIST vectors)', () => {
  it('matches known digests', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
    expect(sha256Hex('a'.repeat(1_000_000))).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
  });
  it('handles UTF-8', () => {
    expect(sha256Hex('é')).toHaveLength(64);
  });
});

describe('normalizeWord', () => {
  it('lowercases, trims, collapses whitespace', () => {
    expect(normalizeWord('  Ice   Cream\t')).toBe('ice cream');
  });
  it('applies NFKC (full-width)', () => {
    expect(normalizeWord('Ｃａｔ')).toBe('cat');
  });
  it('maps curly apostrophes and dash variants', () => {
    expect(normalizeWord('Rock ’n’ Roll')).toBe("rock 'n' roll");
    expect(normalizeWord("Mc’Donald")).toBe("mc'donald");
    for (const d of ['–', '—', '−', '‑']) expect(normalizeWord(`T${d}shirt`)).toBe('t-shirt');
  });
  it('strips trailing periods and surrounding quotes', () => {
    expect(normalizeWord('"Mr."')).toBe('mr');
    expect(normalizeWord('“Hello”')).toBe('hello');
  });
  it('keeps meaningful punctuation', () => {
    expect(normalizeWord('C++')).toBe('c++');
    expect(normalizeWord('C#')).toBe('c#');
    expect(normalizeWord('AT&T')).toBe('at&t');
    expect(normalizeWord('C++')).not.toBe(normalizeWord('C'));
  });
});

describe('normalizeCategory / displayCategory', () => {
  it('folds & and and', () => {
    expect(normalizeCategory('Food and drinks')).toBe('food-and-drinks');
    expect(normalizeCategory('food & drinks')).toBe('food-and-drinks');
  });
  it('keeps related categories distinct', () => {
    expect(normalizeCategory('Dating')).not.toBe(normalizeCategory('Dating and relationships'));
  });
  it('displays trimmed text', () => {
    expect(displayCategory('  food   and drinks ')).toBe('Food and drinks');
  });
});

describe('pairId', () => {
  const id = pairId('Cat', 'Dog');
  it('is order independent and normalization insensitive', () => {
    expect(pairId('Dog', 'Cat')).toBe(id);
    expect(pairId('cat', 'DOG')).toBe(id);
    expect(pairId('  Cat  ', 'Dog\t')).toBe(id);
    expect(pairId('Ｃａｔ', 'Dog')).toBe(id);
  });
  it('has the p_ + 32 hex format', () => {
    expect(id).toMatch(/^p_[0-9a-f]{32}$/);
  });
  it('distinguishes C++/C#/C', () => {
    expect(pairId('C++', 'Java')).not.toBe(pairId('C', 'Java'));
    expect(pairId('C#', 'Java')).not.toBe(pairId('C', 'Java'));
  });
  it('throws for identical normalized words', () => {
    expect(() => pairId('Cat', ' cat ')).toThrow();
  });
});
