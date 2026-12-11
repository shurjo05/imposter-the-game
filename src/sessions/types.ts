import type { DuelOutcome, Faction, Winner, PairSnapshot, EliminationEvent, MrWhiteGuess, GameSettings, PlayerRole, RoleType } from '../core/game/types';

export interface PlayerProfile {
  id: string;
  name: string;
  createdAt: string;
  archived: boolean;
}

export interface ScoringConfig {
  civilianWin: number;
  undercoverWin: number;
  mrWhiteWin: number;
  /** Older saved configurations omit these two fields. */
  duelistWin?: number;
  duelistLoss?: number;
}

const duelDefaults = { duelistWin: 2, duelistLoss: -2 };
export const DEFAULT_SCORING: ScoringConfig = {
  civilianWin: 2, undercoverWin: 3, mrWhiteWin: 5, ...duelDefaults,
};

export function withScoringDefaults(cfg: ScoringConfig): Required<ScoringConfig> {
  return { ...cfg, duelistWin: cfg.duelistWin ?? duelDefaults.duelistWin,
    duelistLoss: cfg.duelistLoss ?? duelDefaults.duelistLoss };
}

export interface Session {
  id: string;
  name: string;
  startedAt: string;
  endedAt: string | null;
  scoring: ScoringConfig;
  /** Locked once the first game in this session starts. */
  scoringLocked: boolean;
}

export type GameStatus = 'completed' | 'draw' | 'abandoned';

export interface GameRecordPlayer {
  role?: PlayerRole;
  partnerId?: string;
  profileId: string;
  name: string; // snapshot
  faction: Faction;
  word: string | null;
  eliminatedAtOrder: number | null;
  basePoints: number;
  /** Signed adjustments to the faction score. */
  adjustments: { reason: string; points: number }[];
  totalPoints: number;
  won: boolean;
}

/** Immutable once written. One per gameId. */
export interface GameRecord {
  activeRoles?: RoleType[];
  duelOutcome?: DuelOutcome;
  memePerformers?: string[];
  gameId: string;
  sessionId: string | null;
  startedAt: string;
  finishedAt: string;
  status: GameStatus;
  winner: Winner | null;
  settings: GameSettings;
  pair: PairSnapshot;
  players: GameRecordPlayer[];
  eliminations: EliminationEvent[];
  guesses: MrWhiteGuess[];
  scoring: ScoringConfig;
}

export interface LeaderboardRow {
  profileId: string;
  name: string; // latest known name
  rank: number; // ties share rank (1,1,3)
  points: number;
  games: number;
  wins: number;
  winRate: number | null; // null when games === 0
}

export interface FactionStats {
  games: number;
  wins: number;
  winRate: number | null;
}

export interface PlayerStats {
  duelWins: number;
  duelLosses: number;
  roleCounts: Record<PlayerRole, number>;
  adjustmentPoints: number;
  profileId: string;
  points: number;
  games: number;
  wins: number;
  winRate: number | null;
  byFaction: Record<Faction, FactionStats>;
  timesEliminatedFirst: number;
  currentStreak: number; // within the scope's most recent session (or the given session)
  longestStreak: number; // max within any single session
}

/** Everything about profiles/sessions/records in one atomically written document. */
export interface CompetitiveData {
  schemaVersion: number;
  profiles: PlayerProfile[];
  sessions: Session[];
  activeSessionId: string | null;
  records: GameRecord[];
  /** Last roster used, for quick rematch. */
  lastRoster: string[];
}
