import type { DocumentKey, StorageAdapter } from './types';
import { StorageCorruptionError } from './types';

export interface LoadOptions<T> {
  /** Schema check: must throw on invalid input, return the typed document otherwise. */
  parse: (raw: unknown) => T;
  /** Upgrade older documents (runs before parse). */
  migrate?: (raw: unknown) => unknown;
  /** Value to use when nothing has ever been saved. */
  fallback: () => T;
}

/**
 * Typed document store over an adapter. Writes are serialized through a single
 * promise chain so they never interleave. Corruption is never silently reset.
 */
export class DocumentStore {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly adapter: StorageAdapter) {}

  private enqueue<R>(task: () => Promise<R>): Promise<R> {
    const run = this.tail.then(task, task);
    this.tail = run.catch(() => undefined);
    return run;
  }

  /** Serializes now (so later mutation of `value` cannot leak in), writes in order. */
  save(key: DocumentKey, value: unknown): Promise<void> {
    const text = JSON.stringify(value);
    return this.enqueue(() => this.adapter.write(key, text));
  }

  load<T>(key: DocumentKey, opts: LoadOptions<T>): Promise<T> {
    return this.enqueue(async () => (await this.loadInternal(key, opts)).value);
  }

  /** Like load, but persists the fallback when nothing exists yet. */
  loadOrInit<T>(key: DocumentKey, opts: LoadOptions<T>): Promise<T> {
    return this.enqueue(async () => {
      const { value, found } = await this.loadInternal(key, opts);
      if (!found) await this.adapter.write(key, JSON.stringify(value));
      return value;
    });
  }

  remove(key: DocumentKey): Promise<void> {
    return this.enqueue(() => this.adapter.remove(key));
  }

  /**
   * Move the corrupt main file (and its backup) aside as `<key>.corrupt-<ts>` so the
   * app can start fresh on the user's explicit request. Returns the quarantine name.
   */
  quarantine(key: DocumentKey, ts: number = Date.now()): Promise<string> {
    return this.enqueue(async () => {
      const name = `${key}.corrupt-${ts}`;
      const main = await this.adapter.read(key);
      if (main !== null) await this.adapter.write(name, main);
      const bak = await this.adapter.read(`${key}.bak`);
      if (bak !== null) await this.adapter.write(`${name}.bak`, bak);
      await this.adapter.remove(key);
      await this.adapter.remove(`${key}.bak`);
      return name;
    });
  }

  private tryParse<T>(text: string, opts: LoadOptions<T>): { ok: true; value: T } | { ok: false; reason: string } {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (e) {
      return { ok: false, reason: `invalid JSON (${(e as Error).message})` };
    }
    // Migration errors (e.g. data from a newer app) are not corruption: let them surface.
    const migrated = opts.migrate ? opts.migrate(json) : json;
    try {
      return { ok: true, value: opts.parse(migrated) };
    } catch (e) {
      return { ok: false, reason: `failed validation (${(e as Error).message})` };
    }
  }

  private async loadInternal<T>(key: DocumentKey, opts: LoadOptions<T>): Promise<{ value: T; found: boolean }> {
    const main = await this.adapter.read(key);
    const bak = await this.adapter.read(`${key}.bak`);
    if (main === null && bak === null) return { value: opts.fallback(), found: false };

    let mainReason = 'main file missing';
    if (main !== null) {
      const res = this.tryParse(main, opts);
      if (res.ok) return { value: res.value, found: true };
      mainReason = res.reason;
    }
    if (bak !== null) {
      const res = this.tryParse(bak, opts);
      if (res.ok) return { value: res.value, found: true };
      throw new StorageCorruptionError(key, `"${key}" is unreadable (${mainReason}) and its backup is too (${res.reason}).`);
    }
    throw new StorageCorruptionError(key, `"${key}" is unreadable (${mainReason}) and has no backup.`);
  }
}

