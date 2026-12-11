import { describe, expect, it } from 'vitest';
import { FsAdapterCore } from '../../src/storage/fsAdapterCore';
import type { FsLike } from '../../src/storage/fsAdapterCore';

class FakeFs implements FsLike {
  files = new Map<string, string>();
  /** Throw when this operation is about to run (simulates a crash). */
  crashBefore: 'rename' | 'copy' | null = null;
  async readFile(p: string) {
    return this.files.get(p) ?? null;
  }
  async writeFile(p: string, d: string) {
    this.files.set(p, d);
  }
  async copy(from: string, to: string) {
    if (this.crashBefore === 'copy') throw new Error('crash');
    const v = this.files.get(from);
    if (v === undefined) throw new Error('ENOENT');
    this.files.set(to, v);
  }
  async rename(from: string, to: string) {
    if (this.crashBefore === 'rename') throw new Error('crash');
    const v = this.files.get(from);
    if (v === undefined) throw new Error('ENOENT');
    this.files.delete(from);
    this.files.set(to, v);
  }
  async remove(p: string) {
    this.files.delete(p);
  }
  async list(dir: string) {
    return [...this.files.keys()].filter((k) => k.startsWith(`${dir}/`)).map((k) => k.slice(dir.length + 1));
  }
  async ensureDir() {}
}

describe('FsAdapterCore', () => {
  it('writes tmp -> bak copy -> rename, leaving only main and bak', async () => {
    const fs = new FakeFs();
    const a = new FsAdapterCore(fs);
    await a.write('history', '{"v":1}');
    await a.write('history', '{"v":2}');
    expect([...fs.files.keys()].sort()).toEqual(['undercover/history', 'undercover/history.bak']);
    expect(await a.read('history')).toBe('{"v":2}');
    expect(fs.files.get('undercover/history.bak')).toBe('{"v":1}');
    expect(await a.keys()).toEqual(['history']);
  });

  it('a crash between the tmp write and the rename keeps the old value', async () => {
    const fs = new FakeFs();
    const a = new FsAdapterCore(fs);
    await a.write('history', '{"v":1}');
    fs.crashBefore = 'rename';
    await expect(a.write('history', '{"v":2}')).rejects.toThrow('crash');
    expect(fs.files.get('undercover/history.tmp')).toBe('{"v":2}');
    expect(await a.read('history')).toBe('{"v":1}');
    fs.crashBefore = null;
    await a.write('history', '{"v":3}');
    expect(await a.read('history')).toBe('{"v":3}');
  });

  it('falls back to .bak when main is missing or unparsable', async () => {
    const fs = new FakeFs();
    const a = new FsAdapterCore(fs);
    await a.write('history', '{"v":1}');
    await a.write('history', '{"v":2}');
    fs.files.set('undercover/history', '{"v":');
    expect(await a.read('history')).toBe('{"v":1}');
    fs.files.delete('undercover/history');
    expect(await a.read('history')).toBe('{"v":1}');
  });

  it('returns corrupt main when there is no usable backup, null when absent', async () => {
    const fs = new FakeFs();
    const a = new FsAdapterCore(fs);
    expect(await a.read('history')).toBeNull();
    fs.files.set('undercover/history', 'junk');
    expect(await a.read('history')).toBe('junk');
  });
});
