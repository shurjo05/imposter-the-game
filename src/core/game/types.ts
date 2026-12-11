/**
 * Core game state. Pure data: serializable to JSON, persisted after every
 * transition so an interrupted game can be resumed exactly.
 */
import type { Difficulty } from '../../words/types';

export type Faction = 'civilian' | 'undercover' | 'mrwhite';
export type Winner = Faction | 'draw';
export type RoleType = 'lovers' | 'revenger' | 'ghost' | 'duelists' | 'mrmeme';
export type PlayerRole = 'lover' | 'revenger' | 'ghost' | 'duelist';
export interface SpecialRoleConfig {
  mode: 'off' | 'all' | 'random';
  enabled: RoleType[];
  randomCount: number;
}
export type DuelOutcome = { winnerId: string; loserId: string; order: number } | { none: true };

export interface GameSettings {
  specialRoles?: SpecialRoleConfig;
  undercoverCount: number;
  mrWhiteCount: number;
  /** Reveal the eliminated player's faction publicly. */
  revealEliminatedFaction: boolean;
  /** Pick a random surviving player to start each discussion round. */
  randomStartingPlayer: boolean;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  undercoverCount: 1,
  mrWhiteCount: 0,
  revealEliminatedFaction: true,
  randomStartingPlayer: true,
};

export interface GamePlayer {
  role?: PlayerRole;
  partnerId?: string;
  ghost?: boolean;
  profileId: string;
  /** Name snapshot at game start. */
  name: string;
  faction: Faction;
  /** null for Mr. White. */
  word: string | null;
  /** Set once when eliminated. */
  eliminatedAtOrder: number | null;
}

/** Snapshot of the selected pair, so results survive word-bank edits. */
export interface PairSnapshot {
  pairId: string;
  civilianWord: string;
  undercoverWord: string;
  category: string;
  difficulty: Difficulty;
}

/** 'chain' is retained for historical records. New events identify the role. */
export type EliminationCause = 'vote' | 'lovers' | 'revenge' | 'chain';

export interface EliminationEvent {
  order: number; // 1-based, global across the game
  round: number;
  profileId: string;
  cause: EliminationCause;
  /** For chain eliminations: who triggered it (Phase 2). */
  triggeredBy?: string;
}

/** Pending interaction that blocks round advancement / victory evaluation. */
export type PendingAction = { kind: 'mrwhite_guess' | 'revenger_pick'; profileId: string };

export type GamePhase =
  | { kind: 'reveal'; index: number; revealed: boolean }
  | { kind: 'discussion' }
  | { kind: 'resolving' } // pending actions in queue
  | { kind: 'finished' }
  | { kind: 'abandoned' };

export interface MrWhiteGuess {
  profileId: string;
  correct: boolean;
  order: number; // elimination order it was attached to
}

export interface GameState {
  schemaVersion: number;
  gameId: string;
  /** null = standalone. Fixed at start. */
  sessionId: string | null;
  startedAt: string;
  settings: GameSettings;
  pair: PairSnapshot;
  /** Reveal order == players order. */
  players: GamePlayer[];
  phase: GamePhase;
  round: number;
  startingPlayerId: string | null;
  activeRoles: RoleType[];
  revengerUsed: boolean;
  duelOutcome?: DuelOutcome;
  memePerformerId: string | null;
  memePerformers: string[];
  eliminations: EliminationEvent[];
  pending: PendingAction[];
  guesses: MrWhiteGuess[];
  /** True once any real secret word has been shown (pair consumed in history). */
  pairConsumed: boolean;
  winner: Winner | null;
  finishedAt: string | null;
}

export type GameAction =
  | { type: 'reveal_show' }
  | { type: 'reveal_hide_next' }
  | { type: 'eliminate'; profileId: string }
  | { type: 'mrwhite_guess'; profileId: string; correct: boolean }
  | { type: 'revenger_pick'; profileId: string; targetId: string | null }
  | { type: 'abandon' };

export class GameRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameRuleError';
  }
}
