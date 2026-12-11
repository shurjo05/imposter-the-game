export type ImportErrorCode =
  | 'file_too_large'
  | 'too_many_records'
  | 'invalid_json'
  | 'invalid_structure'
  | 'invalid_csv'
  | 'missing_columns'
  | 'empty_file';

/** Thrown when a whole import is rejected (as opposed to per-record skips). */
export class ImportError extends Error {
  readonly code: ImportErrorCode;
  constructor(code: ImportErrorCode, message: string) {
    super(message);
    this.name = 'ImportError';
    this.code = code;
  }
}

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_RECORDS = 50_000;
