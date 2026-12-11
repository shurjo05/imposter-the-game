import type { CompetitiveData } from './types';

export const COMPETITIVE_SCHEMA_VERSION = 1;

export function emptyCompetitiveData(): CompetitiveData {
  return {
    schemaVersion: COMPETITIVE_SCHEMA_VERSION,
    profiles: [],
    sessions: [],
    activeSessionId: null,
    records: [],
    lastRoster: [],
  };
}
