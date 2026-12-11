import type { GameState } from '../core/game/types';
import { CompetitiveError } from './errors';
import type { CompetitiveData, GameRecord, GameRecordPlayer, GameStatus, ScoringConfig } from './types';
import { DEFAULT_SCORING, withScoringDefaults } from './types';

/** Base points per profile. Every member of the winning faction scores, eliminated or not. Draw/abandoned: 0. */
export function computeScores(state: GameState, scoring: ScoringConfig): Record<string, number> {
  const out: Record<string, number> = {};
  const winner = state.phase.kind === 'abandoned' ? null : state.winner;
  const points =
    winner === 'civilian'
      ? scoring.civilianWin
      : winner === 'undercover'
        ? scoring.undercoverWin
        : winner === 'mrwhite'
          ? scoring.mrWhiteWin
          : 0;
  for (const p of state.players) out[p.profileId] = p.faction === winner ? points : 0;
  return out;
}

export interface FinalizeResult {
  data: CompetitiveData;
  alreadyFinalized: boolean;
}

/** Idempotent: a second call for the same gameId returns the data unchanged. */
export function finalizeGame(data: CompetitiveData, state: GameState, now: string): FinalizeResult {
  if (data.records.some((r) => r.gameId === state.gameId)) return { data, alreadyFinalized: true };
  const abandoned = state.phase.kind === 'abandoned';
  if (!abandoned && state.phase.kind !== 'finished') throw new CompetitiveError('Game is not over.');

  const session = state.sessionId ? data.sessions.find((s) => s.id === state.sessionId) : undefined;
  const scoring = withScoringDefaults(session?.scoring ?? DEFAULT_SCORING);
  const scores = computeScores(state, scoring);
  const winner = abandoned ? null : state.winner;
  const status: GameStatus = abandoned ? 'abandoned' : winner === 'draw' ? 'draw' : 'completed';

  const players: GameRecordPlayer[] = state.players.map((p) => {
    const base = scores[p.profileId] ?? 0;
    const adjustments: GameRecordPlayer['adjustments'] = [];
    const duel = state.duelOutcome;
    if (!abandoned && duel && 'winnerId' in duel) {
      if (p.profileId === duel.winnerId) adjustments.push({ reason: 'duelist_win', points: scoring.duelistWin });
      if (p.profileId === duel.loserId) adjustments.push({ reason: 'duelist_loss', points: scoring.duelistLoss });
    }
    return {
      profileId: p.profileId,
      name: p.name,
      faction: p.faction,
      word: p.word,
      eliminatedAtOrder: p.eliminatedAtOrder,
      ...(p.role && { role: p.role }),
      ...(p.partnerId !== undefined && { partnerId: p.partnerId }),
      basePoints: base,
      adjustments,
      totalPoints: adjustments.reduce((total, a) => total + a.points, base),
      won: winner !== null && winner !== 'draw' && p.faction === winner,
    };
  });

  const record: GameRecord = {
    activeRoles: [...state.activeRoles],
    ...(state.duelOutcome && { duelOutcome: { ...state.duelOutcome } }),
    memePerformers: [...state.memePerformers],
    gameId: state.gameId,
    sessionId: state.sessionId,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt ?? now,
    status,
    winner,
    settings: structuredClone(state.settings),
    pair: { ...state.pair },
    players,
    eliminations: state.eliminations.map((e) => ({ ...e })),
    guesses: state.guesses.map((g) => ({ ...g })),
    scoring,
  };
  return {
    data: { ...data, records: [...data.records, record], lastRoster: state.players.map((p) => p.profileId) },
    alreadyFinalized: false,
  };
}
