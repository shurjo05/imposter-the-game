export type MigrationStep = (doc: Record<string, unknown>) => Record<string, unknown>;

export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MigrationError';
  }
}

/**
 * Upgrade `doc` to `currentVersion`. `steps[n]` migrates version n to n + 1.
 * A missing `schemaVersion` counts as 0. Documents from a newer app version throw.
 */
export function runMigrations(
  doc: unknown,
  currentVersion: number,
  steps: Record<number, MigrationStep>,
): Record<string, unknown> {
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
    throw new MigrationError('Document is not an object.');
  }
  let cur = doc as Record<string, unknown>;
  const raw = cur.schemaVersion;
  let version = raw === undefined ? 0 : raw;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    throw new MigrationError('Invalid schemaVersion.');
  }
  if (version > currentVersion) {
    throw new MigrationError(
      `Data was saved by a newer app version (schema ${version}, this app supports ${currentVersion}). Update the app.`,
    );
  }
  while (version < currentVersion) {
    const step = steps[version];
    if (!step) throw new MigrationError(`No migration from schema ${version} to ${version + 1}.`);
    cur = { ...step(cur), schemaVersion: version + 1 };
    version += 1;
  }
  return cur;
}
