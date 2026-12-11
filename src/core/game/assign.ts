import type { Rng } from '../rng';
import { shuffle } from '../rng';
import { GAME_STATE_SCHEMA_VERSION } from './helpers';
import { assignRoles, planRoles } from './roles';
import type { Difficulty } from '../../words/types';
import type { Faction, GamePlayer, GameSettings, GameState } from './types';
import { GameRuleError } from './types';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 20;

export function validateSetup(playerCount: number, settings: GameSettings): string[] {
  const errors: string[] = [];
  const { undercoverCount: u, mrWhiteCount: w } = settings;
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    errors.push(`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
  }
  if (!Number.isInteger(u) || u < 0) errors.push('Undercover count must be a whole number, 0 or more.');
  if (!Number.isInteger(w) || w < 0) errors.push('Mr. White count must be a whole number, 0 or more.');
  if (errors.length > 0) return errors;
  if (u + w < 1) errors.push('At least one Undercover or Mr. White is required.');
  const civilians = playerCount - u - w;
  // Spec: a civilian majority at game start, i.e. civilians strictly outnumber Undercover + Mr. White.
  if (civilians <= u + w) errors.push('Civilians must be a majority: add players or reduce Undercover / Mr. White.');
  return errors;
}

export interface CreateGameInput {
  gameId: string;
  sessionId: string | null;
  players: { profileId: string; name: string }[];
  settings: GameSettings;
  pair: { pairId: string; wordA: string; wordB: string; category: string; difficulty: Difficulty };
  rng: Rng;
  now: string;
}

export function createGame(input: CreateGameInput): GameState {
  const { players, settings, pair, rng } = input;
  const errors = validateSetup(players.length, settings);
  if (errors.length > 0) throw new GameRuleError(errors.join(' '));
  if (new Set(players.map((p) => p.profileId)).size !== players.length) {
    throw new GameRuleError('Duplicate players in roster.');
  }

  const civilians = players.length - settings.undercoverCount - settings.mrWhiteCount;
  const factions: Faction[] = [
    ...Array<Faction>(civilians).fill('civilian'),
    ...Array<Faction>(settings.undercoverCount).fill('undercover'),
    ...Array<Faction>(settings.mrWhiteCount).fill('mrwhite'),
  ];
  const shuffled = shuffle(rng, factions);
  const civilianIsA = rng.next() < 0.5;
  const civilianWord = civilianIsA ? pair.wordA : pair.wordB;
  const undercoverWord = civilianIsA ? pair.wordB : pair.wordA;

  const gamePlayers: GamePlayer[] = players.map((p, i) => {
    const faction = shuffled[i] as Faction;
    return {
      profileId: p.profileId,
      name: p.name,
      faction,
      word: faction === 'civilian' ? civilianWord : faction === 'undercover' ? undercoverWord : null,
      eliminatedAtOrder: null,
    };
  });

  const { roles } = planRoles(players.length, settings.specialRoles, rng);
  assignRoles(gamePlayers, roles, rng);
  return {
    schemaVersion: GAME_STATE_SCHEMA_VERSION,
    activeRoles: roles,
    memePerformerId: null,
    memePerformers: [],
    revengerUsed: false,
    gameId: input.gameId,
    sessionId: input.sessionId,
    startedAt: input.now,
    settings: settings.specialRoles ? structuredClone(settings) : { ...settings },
    pair: {
      pairId: pair.pairId,
      civilianWord,
      undercoverWord,
      category: pair.category,
      difficulty: pair.difficulty,
    },
    players: gamePlayers,
    phase: { kind: 'reveal', index: 0, revealed: false },
    round: 1,
    startingPlayerId: null,
    eliminations: [],
    pending: [],
    guesses: [],
    pairConsumed: false,
    winner: null,
    finishedAt: null,
  };
}
