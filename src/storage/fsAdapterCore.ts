import type { StorageAdapter } from './types';

/** The small filesystem surface the file-backed adapter needs (injected; faked in tests). */
export interface FsLike {
  /** null when the file does not exist. */
  readFile(path: string): Promise<string | null>;
  writeFile(path: string, data: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  /** Moves `from` over `to`, replacing it if it exists. */
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** File names (not paths) in the directory. */
  list(dir: string): Promise<string[]>;
  ensureDir(dir: string): Promise<void>;
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

const AUX = /\.(tmp|bak)$/;

/**
 * Atomic file adapter: write `<key>.tmp`, copy current `<key>` to `<key>.bak`, rename tmp over key.
 * A crash before the rename leaves the old main file intact. On read, a missing or unparsable
 * main file falls back to `<key>.bak`.
 */
export class FsAdapterCore implements StorageAdapter {
  constructor(
    private readonly fs: FsLike,
    private readonly dir = 'undercover',
  ) {}

  private path(key: string): string {
    return `${this.dir}/${key}`;
  }

  async read(key: string): Promise<string | null> {
    const main = await this.fs.readFile(this.path(key));
    if (main !== null && isJson(main)) return main;
    const bak = await this.fs.readFile(this.path(`${key}.bak`));
    if (bak !== null && isJson(bak)) return bak;
    return main; // let the caller see (and report) corrupt main; null if absent
  }

  async write(key: string, value: string): Promise<void> {
    await this.fs.ensureDir(this.dir);
    const main = this.path(key);
    const tmp = this.path(`${key}.tmp`);
    await this.fs.writeFile(tmp, value);
    if (!AUX.test(key) && (await this.fs.readFile(main)) !== null) {
      await this.fs.copy(main, this.path(`${key}.bak`));
    }
    await this.fs.rename(tmp, main);
  }

  async remove(key: string): Promise<void> {
    await this.fs.remove(this.path(key));
  }

  async keys(): Promise<string[]> {
    await this.fs.ensureDir(this.dir);
    return (await this.fs.list(this.dir)).filter((n) => !AUX.test(n));
  }
}
