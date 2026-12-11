import type { StorageAdapter } from './types';

const AUX = /\.(tmp|bak)$/;

/** Minimal subset of the Web Storage API. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length: number;
  key(index: number): string | null;
}

/**
 * localStorage-backed adapter. Two-slot write: `key.tmp` first, then `key`
 * (with the previous value preserved in `key.bak`), then the tmp slot is cleared.
 */
export class BrowserAdapter implements StorageAdapter {
  constructor(
    private readonly storage: KeyValueStorage = globalThis.localStorage,
    private readonly prefix = 'undercover:',
  ) {}

  private k(key: string): string {
    return this.prefix + key;
  }

  async read(key: string): Promise<string | null> {
    return this.storage.getItem(this.k(key));
  }

  async write(key: string, value: string): Promise<void> {
    this.storage.setItem(this.k(`${key}.tmp`), value);
    if (!AUX.test(key)) {
      const prev = this.storage.getItem(this.k(key));
      if (prev !== null) this.storage.setItem(this.k(`${key}.bak`), prev);
    }
    this.storage.setItem(this.k(key), value);
    this.storage.removeItem(this.k(`${key}.tmp`));
  }

  async remove(key: string): Promise<void> {
    this.storage.removeItem(this.k(key));
  }

  async keys(): Promise<string[]> {
    const out: string[] = [];
    for (let i = 0; i < this.storage.length; i++) {
      const raw = this.storage.key(i);
      if (raw?.startsWith(this.prefix)) {
        const name = raw.slice(this.prefix.length);
        if (!AUX.test(name)) out.push(name);
      }
    }
    return out;
  }
}
