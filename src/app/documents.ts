import { z } from 'zod';
import { DEFAULT_GAME_SETTINGS } from '../core/game/types';
import { GAME_STATE_SCHEMA_VERSION, migrateGameState } from '../core/game/helpers';
import { DEFAULT_SELECTION_CONFIG } from '../selection/types';
import { DIFFICULTIES } from '../words/types';
import type { AppSettings } from '../settings/types';
import { runMigrations } from '../storage/migrations';
import { upgradePairLibraries } from '../words/bank';

const str = z.string();
const num = z.number();
const int = z.number().int();
const bool = z.boolean();
const strings = z.array(str);
const faction = z.enum(['civilian', 'undercover', 'mrwhite']);
const winner = z.enum(['civilian', 'undercover', 'mrwhite', 'draw']).nullable();
const difficulty = z.enum(DIFFICULTIES);
const schemaVersion = z.literal(1);
const roleType = z.enum(['lovers', 'revenger', 'ghost', 'duelists', 'mrmeme']);
const role = z.enum(['lover', 'revenger', 'ghost', 'duelist']);
const duelOutcome = z.union([z.object({ winnerId: str, loserId: str, order: int }), z.object({ none: z.literal(true) })]);
const gameSettings = z.object({
  specialRoles: z.object({ mode: z.enum(['off', 'all', 'random']), enabled: roleType.array(), randomCount: int.nonnegative() }).optional(),
  undercoverCount: int.nonnegative(), mrWhiteCount: int.nonnegative(),
  revealEliminatedFaction: bool, randomStartingPlayer: bool,
});
const selectionFilters = z.object({ libraryIds: strings, categories: strings, difficulties: difficulty.array(), includeAdult: bool,
  excludedTopics: z.record(str, strings).default({}) });
export const settingsSchema = z.object({
  schemaVersion, theme: z.enum(['dark', 'light']), game: gameSettings, filters: selectionFilters,
  selection: z.object({ wordCooldownGames: int.min(0).max(200), conceptWindowGames: int.nonnegative(),
    conceptPenaltyStrength: num.min(0).max(1), categoryWindowGames: int.nonnegative() }),
});
export function defaultSettings(): AppSettings {
  return { schemaVersion: 1, theme: 'dark', game: { ...DEFAULT_GAME_SETTINGS }, selection: { ...DEFAULT_SELECTION_CONFIG },
    filters: { libraryIds: ['masjv'], categories: [], difficulties: [...DIFFICULTIES], includeAdult: false, excludedTopics: {} } };
}
export const bankSchema = z.object({
  schemaVersion, normalizationVersion: int, idAliases: z.record(str, str),
  libraries: z.array(z.object({ id: str, name: str, provenance: z.enum(['verified','generated','imported']),
    source: str, license: str, bundled: bool, createdAt: str })),
  pairs: z.array(z.preprocess((pair: unknown) => (pair !== null && typeof pair === 'object' ? upgradePairLibraries(pair) : pair),
    z.object({ id: str, wordA: str, wordB: str, category: str, difficulty, conceptTags: strings, libraryIds: strings.min(1), addedAt: str }))),
});
export const historySchema = z.object({
  schemaVersion, nextSequence: int.nonnegative(),
  events: z.array(z.object({ gameId: str, pairId: str, sequence: int, normalizedWords: z.tuple([str,str]),
    wordKeys: strings, conceptKeys: strings, category: str, difficulty, playedAt: str })),
  resets: z.array(z.object({ at: str, scope: z.union([z.literal('all'), z.object({ categories: strings })]), removedEvents: int })),
  resetGameId: str.optional(),
});
const pair = z.object({ pairId: str, civilianWord: str, undercoverWord: str, category: str, difficulty });
const player = z.object({ profileId: str, name: str, faction, word: str.nullable(), eliminatedAtOrder: int.nullable(),
  role: role.optional(), partnerId: str.optional() });
const eliminations = z.array(z.object({ order: int, round: int, profileId: str, cause: z.enum(['vote','chain','lovers','revenge']), triggeredBy: str.optional() }));
const guesses = z.array(z.object({ profileId: str, correct: bool, order: int }));
const common = { gameId: str, sessionId: str.nullable(), startedAt: str, pair, settings: gameSettings, eliminations, guesses, winner };
export const gameSchema = z.object({
  schemaVersion: z.literal(GAME_STATE_SCHEMA_VERSION), ...common, players: player.extend({ ghost: bool.optional() }).array().min(1),
  activeRoles: roleType.array(), revengerUsed: bool, duelOutcome: duelOutcome.optional(),
  memePerformerId: str.nullable(), memePerformers: strings,
  phase: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('reveal'), index: int.nonnegative(), revealed: bool }), z.object({ kind: z.literal('discussion') }),
    z.object({ kind: z.literal('resolving') }), z.object({ kind: z.literal('finished') }), z.object({ kind: z.literal('abandoned') }),
  ]),
  round: int, startingPlayerId: str.nullable(), pending: z.array(z.object({ kind: z.enum(['mrwhite_guess', 'revenger_pick']), profileId: str })),
  pairConsumed: bool, finishedAt: str.nullable(), filters: selectionFilters.optional(), startPending: bool.optional(),
  conceptTags: strings.optional(), announcementOrder: int.positive().optional(), revengeTargetId: str.optional(),
}).refine(g => (g.phase.kind !== 'reveal' || g.phase.index < g.players.length) &&
  (g.phase.kind !== 'resolving' || g.pending.some(p => g.players.some(player => p.profileId === player.profileId)))).nullable();
const scoring = z.object({ civilianWin: int, undercoverWin: int, mrWhiteWin: int, duelistWin: int.optional(), duelistLoss: int.optional() });
export const competitiveSchema = z.object({
  schemaVersion, activeSessionId: str.nullable(), lastRoster: strings,
  profiles: z.array(z.object({ id: str, name: str, createdAt: str, archived: bool })),
  sessions: z.array(z.object({ id: str, name: str, startedAt: str, endedAt: str.nullable(), scoring, scoringLocked: bool })),
  records: z.array(z.object({ ...common, finishedAt: str, status: z.enum(['completed','draw','abandoned']), scoring,
    activeRoles: roleType.array().optional(), duelOutcome: duelOutcome.optional(), memePerformers: strings.optional(),
    players: z.array(player.extend({ basePoints: int, totalPoints: int, won: bool, adjustments: z.array(z.object({ reason: str, points: int })) })) })),
});

export function migrate(raw: unknown, currentGame = false) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  // Bad version fields need the same backup/quarantine flow as malformed content.
  // A valid newer version must still surface the migration error without changing data.
  const version = 'schemaVersion' in raw ? raw.schemaVersion : undefined;
  if (version !== undefined && (typeof version !== 'number' || !Number.isInteger(version) || version < 0)) return raw;
  return currentGame
    ? runMigrations(raw, GAME_STATE_SCHEMA_VERSION, { 0: doc => doc, 1: migrateGameState })
    : runMigrations(raw, 1, { 0: doc => doc });
}
