/**
 * Low-level key/value document storage. Implementations: Capacitor Filesystem
 * (Android, app-private Directory.Data), browser (IndexedDB/localStorage) and
 * in-memory (tests, with injectable failures).
 */
export interface StorageAdapter {
  read(key: string): Promise<string | null>;
  /** Must be atomic from the caller's view: either the old or the new value survives. */
  write(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export type DocumentKey = 'wordbank' | 'history' | 'competitive' | 'currentGame' | 'settings';

export class StorageCorruptionError extends Error {
  constructor(
    public readonly key: DocumentKey,
    message: string,
  ) {
    super(message);
    this.name = 'StorageCorruptionError';
  }
}
