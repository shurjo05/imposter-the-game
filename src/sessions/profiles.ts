import { CompetitiveError } from './errors';
import type { CompetitiveData, PlayerProfile } from './types';

function cleanName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw new CompetitiveError('Name cannot be empty.');
  return trimmed;
}

function assertUnique(data: CompetitiveData, name: string, exceptId: string | null): void {
  const lower = name.toLowerCase();
  const clash = data.profiles.some((p) => !p.archived && p.id !== exceptId && p.name.toLowerCase() === lower);
  if (clash) throw new CompetitiveError(`A player named "${name}" already exists.`);
}

function getProfile(data: CompetitiveData, id: string): PlayerProfile {
  const p = data.profiles.find((x) => x.id === id);
  if (!p) throw new CompetitiveError('Unknown player.');
  return p;
}

export function addProfile(data: CompetitiveData, input: { id: string; name: string; now: string }): CompetitiveData {
  const name = cleanName(input.name);
  assertUnique(data, name, null);
  if (data.profiles.some((p) => p.id === input.id)) throw new CompetitiveError('Duplicate player id.');
  const profile: PlayerProfile = { id: input.id, name, createdAt: input.now, archived: false };
  return { ...data, profiles: [...data.profiles, profile] };
}

/** Renames the profile only; existing records keep their name snapshots. */
export function renameProfile(data: CompetitiveData, id: string, newName: string): CompetitiveData {
  getProfile(data, id);
  const name = cleanName(newName);
  assertUnique(data, name, id);
  return { ...data, profiles: data.profiles.map((p) => (p.id === id ? { ...p, name } : p)) };
}

export function archiveProfile(data: CompetitiveData, id: string): CompetitiveData {
  getProfile(data, id);
  return {
    ...data,
    profiles: data.profiles.map((p) => (p.id === id ? { ...p, archived: true } : p)),
    lastRoster: data.lastRoster.filter((x) => x !== id),
  };
}

export function unarchiveProfile(data: CompetitiveData, id: string): CompetitiveData {
  const p = getProfile(data, id);
  assertUnique(data, p.name, id);
  return { ...data, profiles: data.profiles.map((x) => (x.id === id ? { ...x, archived: false } : x)) };
}

export function isProfileReferenced(data: CompetitiveData, id: string): boolean {
  return data.records.some((r) => r.players.some((pl) => pl.profileId === id));
}

/** Hard delete is only allowed for profiles that appear in no game record. */
export function deleteProfile(data: CompetitiveData, id: string): CompetitiveData {
  getProfile(data, id);
  if (isProfileReferenced(data, id)) {
    throw new CompetitiveError('This player has game history; archive them instead.');
  }
  return {
    ...data,
    profiles: data.profiles.filter((p) => p.id !== id),
    lastRoster: data.lastRoster.filter((x) => x !== id),
  };
}

/** Latest known display name: the profile's current name, else the newest record snapshot. */
export function displayName(data: CompetitiveData, id: string): string {
  const p = data.profiles.find((x) => x.id === id);
  if (p) return p.name;
  for (let i = data.records.length - 1; i >= 0; i--) {
    const rec = data.records[i];
    const pl = rec?.players.find((x) => x.profileId === id);
    if (pl) return pl.name;
  }
  return 'Unknown';
}
