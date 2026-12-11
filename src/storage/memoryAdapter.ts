import type { StorageAdapter } from './types';

const AUX = /\.(tmp|bak)$/;

/** In-memory adapter for tests. Mirrors the real adapters: keeps `<key>.bak` = previous value. */
export class MemoryAdapter implements StorageAdapter {
  readonly files = new Map<string, string>();
  private failWrites = 0;

  /** The next `count` writes reject and leave the stored value untouched. */
  failNextWrite(count = 1): void {
    this.failWrites += count;
  }

  /** Overwrite the raw stored text (simulates corruption). */
  corrupt(key: string, text: string): void {
    this.files.set(key, text);
  }

  async read(key: string): Promise<string | null> {
    return this.files.get(key) ?? null;
  }

  async write(key: string, value: string): Promise<void> {
    if (this.failWrites > 0) {
      this.failWrites--;
      throw new Error('MemoryAdapter: injected write failure');
    }
    const prev = this.files.get(key);
    if (prev !== undefined && !AUX.test(key)) this.files.set(`${key}.bak`, prev);
    this.files.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.files.delete(key);
  }

  async keys(): Promise<string[]> {
    return [...this.files.keys()].filter((k) => !AUX.test(k));
  }
}
