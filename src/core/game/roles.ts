import { pickOne, shuffle, type Rng } from '../rng';
import { GameRuleError, type GamePlayer, type RoleType, type SpecialRoleConfig } from './types';

const rules = {
  lovers: { slots: 2, minimum: 5, requirement: 'Lovers need' },
  revenger: { slots: 1, minimum: 5, requirement: 'Revenger needs' },
  ghost: { slots: 1, minimum: 3, requirement: 'Ghost needs' },
  duelists: { slots: 2, minimum: 5, requirement: 'Duelists need' },
  mrmeme: { slots: 0, minimum: 3, requirement: 'Mr. Meme needs' },
} as const;

export function roleMinimum(role: RoleType): number {
  return rules[role].minimum;
}

function seats(roles: RoleType[]) {
  return roles.reduce((total, role) => total + rules[role].slots, 0);
}

function minimumNotes(playerCount: number, enabled: RoleType[]) {
  return enabled.filter(role => rules[role].minimum > playerCount)
    .map(role => `${rules[role].requirement} at least ${rules[role].minimum} players.`);
}

function invalidCount(config: SpecialRoleConfig) {
  return config.mode === 'random' && (!Number.isInteger(config.randomCount) || config.randomCount < 0);
}

export function validateRoles(playerCount: number, config?: SpecialRoleConfig): string[] {
  if (!config || config.mode === 'off') return [];
  const enabled = [...new Set(config.enabled)];
  const errors = minimumNotes(playerCount, enabled);
  if (config.mode === 'all' && seats(enabled) > playerCount) {
    errors.push(`The enabled roles need ${seats(enabled)} distinct players.`);
  }
  if (invalidCount(config)) errors.push('Random role count must be a nonnegative whole number.');
  return errors;
}

export function planRoles(playerCount: number, config: SpecialRoleConfig | undefined, rng: Rng):
    { roles: RoleType[]; notes: string[] } {
  if (!config || config.mode === 'off') return { roles: [], notes: [] };
  if (invalidCount(config)) throw new GameRuleError('Random role count must be a nonnegative whole number.');
  const enabled = [...new Set(config.enabled)];
  const notes = minimumNotes(playerCount, enabled);
  let roles = enabled.filter(role => rules[role].minimum <= playerCount);
  if (config.mode === 'all') {
    const dropOrder: RoleType[] = ['duelists', 'lovers', 'revenger', 'ghost'];
    for (const role of dropOrder) {
      if (seats(roles) <= playerCount) break;
      if (!roles.includes(role)) continue;
      roles = roles.filter(candidate => candidate !== role);
      notes.push(`Dropped ${role} because there are too few player slots.`);
    }
    return { roles, notes };
  }

  // At most 32 subsets. Sampling the final list avoids favoring cheaper roles.
  let subsets: RoleType[][] = [[]];
  for (const role of roles) {
    const added = subsets.map(subset => [...subset, role]);
    subsets = subsets.concat(added.filter(subset => seats(subset) <= playerCount));
  }
  const size = Math.min(config.randomCount, Math.max(...subsets.map(subset => subset.length)));
  if (size < config.randomCount) notes.push(`Requested ${config.randomCount} roles, but only ${size} fit.`);
  const candidates = subsets.filter(subset => subset.length === size);
  return { roles: candidates.length === 1 ? candidates[0]! : pickOne(rng, candidates), notes };
}

/** The seats belong to a newly created game. Factions and reveal order stay fixed. */
export function assignRoles(players: GamePlayer[], roles: RoleType[], rng: Rng): void {
  if (!seats(roles)) return;
  const available = shuffle(rng, players);
  for (const role of roles) {
    if (role === 'mrmeme') continue;
    const player = available.pop()!;
    if (role === 'lovers' || role === 'duelists') {
      const partner = available.pop()!;
      player.role = partner.role = role === 'lovers' ? 'lover' : 'duelist';
      player.partnerId = partner.profileId;
      partner.partnerId = player.profileId;
    } else {
      player.role = role;
    }
  }
}
