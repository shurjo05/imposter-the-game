import { describe, expect, it } from 'vitest';
import { DocumentStore, MemoryAdapter, StorageCorruptionError, BrowserAdapter, runMigrations, MigrationError } from '../../src/storage';
import type { StorageAdapter } from '../../src/storage';

interface Doc {
  schemaVersion: number;
  n: number;
}
const parse = (raw: unknown): Doc => {
  const o = raw as Partial<Doc> | null;
  if (!o || typeof o.n !== 'number' || o.schemaVersion !== 1) throw new Error('bad doc');
  return o as Doc;
};
const opts = { parse, fallback: (): Doc => ({ schemaVersion: 1, n: 0 }) };

describe('DocumentStore', () => {
  it('round trips and returns the fallback when nothing is saved', async () => {
    const store = new DocumentStore(new MemoryAdapter());
    expect(await store.load('settings', opts)).toEqual({ schemaVersion: 1, n: 0 });
    await store.save('settings', { schemaVersion: 1, n: 5 });
    expect(await store.load('settings', opts)).toEqual({ schemaVersion: 1, n: 5 });
  });

  it('loadOrInit persists the fallback', async () => {
    const mem = new MemoryAdapter();
    const store = new DocumentStore(mem);
    await store.loadOrInit('settings', opts);
    expect(await mem.read('settings')).toBe('{"schemaVersion":1,"n":0}');
  });

  it('serializes concurrent writes: no interleaving, last value wins', async () => {
    let active = 0;
    let maxActive = 0;
    const order: string[] = [];
    const mem = new MemoryAdapter();
    const slow: StorageAdapter = {
      read: (k) => mem.read(k),
      remove: (k) => mem.remove(k),
      keys: () => mem.keys(),
      async write(k, v) {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, Math.random() * 10));
        order.push(v);
        await mem.write(k, v);
        active--;
      },
    };
    const store = new DocumentStore(slow);
    await Promise.all([1, 2, 3, 4, 5].map((n) => store.save('history', { schemaVersion: 1, n })));
    expect(maxActive).toBe(1);
    expect(order).toEqual([1, 2, 3, 4, 5].map((n) => JSON.stringify({ schemaVersion: 1, n })));
    expect((await store.load('history', opts)).n).toBe(5);
  });

  it('a failed write keeps the previous value and does not poison the queue', async () => {
    const mem = new MemoryAdapter();
    const store = new DocumentStore(mem);
    await store.save('history', { schemaVersion: 1, n: 1 });
    mem.failNextWrite();
    await expect(store.save('history', { schemaVersion: 1, n: 2 })).rejects.toThrow();
    expect((await store.load('history', opts)).n).toBe(1);
    await store.save('history', { schemaVersion: 1, n: 3 });
    expect((await store.load('history', opts)).n).toBe(3);
  });

  it('recovers from a corrupt main file using the backup', async () => {
    const mem = new MemoryAdapter();
    const store = new DocumentStore(mem);
    await store.save('competitive', { schemaVersion: 1, n: 1 });
    await store.save('competitive', { schemaVersion: 1, n: 2 });
    mem.corrupt('competitive', '{"schemaVersion":1,"n":');
    expect((await store.load('competitive', opts)).n).toBe(1);
  });

  it('treats schema-invalid main as corrupt too', async () => {
    const mem = new MemoryAdapter();
    const store = new DocumentStore(mem);
    await store.save('competitive', { schemaVersion: 1, n: 1 });
    await store.save('competitive', { schemaVersion: 1, n: 2 });
    mem.corrupt('competitive', '{"schemaVersion":1,"n":"x"}');
    expect((await store.load('competitive', opts)).n).toBe(1);
  });

  it('throws StorageCorruptionError when main and backup are both bad, and never resets', async () => {
    const mem = new MemoryAdapter();
    const store = new DocumentStore(mem);
    await store.save('competitive', { schemaVersion: 1, n: 1 });
    await store.save('competitive', { schemaVersion: 1, n: 2 });
    mem.corrupt('competitive', 'garbage');
    mem.corrupt('competitive.bak', 'also garbage');
    await expect(store.load('competitive', opts)).rejects.toBeInstanceOf(StorageCorruptionError);
    await expect(store.loadOrInit('competitive', opts)).rejects.toBeInstanceOf(StorageCorruptionError);
    expect(await mem.read('competitive')).toBe('garbage');
  });

  it('corrupt main with no backup throws; quarantine moves it aside for a fresh start', async () => {
    const mem = new MemoryAdapter();
    const store = new DocumentStore(mem);
    mem.corrupt('history', 'nope');
    await expect(store.load('history', opts)).rejects.toBeInstanceOf(StorageCorruptionError);
    const name = await store.quarantine('history', 123);
    expect(name).toBe('history.corrupt-123');
    expect(await mem.read(name)).toBe('nope');
    expect(await mem.read('history')).toBeNull();
    expect(await store.load('history', opts)).toEqual({ schemaVersion: 1, n: 0 });
  });

  it('applies migrations on load and lets future-version errors through', async () => {
    const mem = new MemoryAdapter();
    const store = new DocumentStore(mem);
    mem.corrupt('settings', '{"count":4}');
    const migrate = (raw: unknown) =>
      runMigrations(raw, 1, { 0: (d) => ({ n: d.count }) });
    expect(await store.load('settings', { ...opts, migrate })).toEqual({ schemaVersion: 1, n: 4 });
    mem.corrupt('settings', '{"schemaVersion":9,"n":1}');
    await expect(store.load('settings', { ...opts, migrate })).rejects.toBeInstanceOf(MigrationError);
  });
});

describe('runMigrations', () => {
  const steps = {
    0: (d: Record<string, unknown>) => ({ ...d, name: d.title, title: undefined }),
    1: (d: Record<string, unknown>) => ({ ...d, tags: [] }),
  };
  it('chains v0 -> v2', () => {
    expect(runMigrations({ title: 'x' }, 2, steps)).toEqual({ schemaVersion: 2, name: 'x', title: undefined, tags: [] });
  });
  it('leaves current docs alone and runs only needed steps', () => {
    expect(runMigrations({ schemaVersion: 1, name: 'x' }, 2, steps)).toEqual({ schemaVersion: 2, name: 'x', tags: [] });
    const cur = { schemaVersion: 2 };
    expect(runMigrations(cur, 2, steps)).toEqual(cur);
  });
  it('rejects future versions, missing steps and non-objects', () => {
    expect(() => runMigrations({ schemaVersion: 3 }, 2, steps)).toThrow(/newer app version/);
    expect(() => runMigrations({ schemaVersion: 0 }, 2, {})).toThrow(MigrationError);
    expect(() => runMigrations([], 2, steps)).toThrow(MigrationError);
    expect(() => runMigrations({ schemaVersion: 'x' }, 2, steps)).toThrow(MigrationError);
  });
});

describe('BrowserAdapter', () => {
  function fakeStorage() {
    const m = new Map<string, string>();
    return {
      m,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      get length() {
        return m.size;
      },
      key: (i: number) => [...m.keys()][i] ?? null,
    };
  }
  it('keeps the previous value as .bak and hides aux keys', async () => {
    const st = fakeStorage();
    const a = new BrowserAdapter(st);
    await a.write('history', 'one');
    await a.write('history', 'two');
    expect(await a.read('history')).toBe('two');
    expect(await a.read('history.bak')).toBe('one');
    expect(st.m.has('undercover:history.tmp')).toBe(false);
    expect(await a.keys()).toEqual(['history']);
  });
});
