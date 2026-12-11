import { describe, expect, it } from 'vitest';
import { migrateGameState, type GameState } from '../../src/core/game';
import { DEFAULT_SCORING, finalizeGame, leaderboard, playerStats, updateSessionScoring, withScoringDefaults } from '../../src/sessions';
import { act, inDiscussion, NOW } from '../game/util';
import { dataWith } from './util';

const data = () => dataWith(['One', 'Two', 'Three', 'Four', 'Five']);
const legacyScoring = { civilianWin: 2, undercoverWin: 3, mrWhiteWin: 5 };

function finished() {
  const base = inDiscussion('ccccu', { specialRoles: { mode: 'all', enabled: ['mrmeme'], randomCount: 0 } });
  const roles: GameState = {
    ...base, sessionId: 's1', activeRoles: ['duelists', 'ghost', 'mrmeme'],
    players: base.players.map(p => {
      if (p.profileId === 'p1') return { ...p, role: 'ghost' };
      if (p.profileId === 'p4') return { ...p, role: 'duelist', partnerId: 'p5' };
      if (p.profileId === 'p5') return { ...p, role: 'duelist', partnerId: 'p4' };
      return p;
    }),
  };
  const ghost = act(roles, { type: 'eliminate', profileId: 'p1' }).state;
  return act(ghost, { type: 'eliminate', profileId: 'p5' }).state;
}

describe('role scoring and stats', () => {
  it('awards faction points to an eliminated Ghost and applies signed duel adjustments once', () => {
    const game = finished();
    const first = finalizeGame(data(), game, NOW);
    const again = finalizeGame(first.data, game, NOW);
    expect(again.alreadyFinalized).toBe(true);
    expect(again.data).toBe(first.data);
    const { records, profiles, sessions } = first.data;
    const [record] = records;
    expect(record).toMatchObject({ activeRoles: game.activeRoles, duelOutcome: game.duelOutcome, memePerformers: game.memePerformers });
    expect(record?.memePerformers).toHaveLength(2);
    expect(record?.players[0]).toMatchObject({ role: 'ghost', won: true, basePoints: 2, totalPoints: 2 });
    expect(record?.players[3]).toMatchObject({ role: 'duelist', partnerId: 'p5', basePoints: 2, totalPoints: 4,
      adjustments: [{ reason: 'duelist_win', points: 2 }] });
    expect(record?.players[4]).toMatchObject({ totalPoints: -2, adjustments: [{ reason: 'duelist_loss', points: -2 }] });
    expect(leaderboard(records, profiles, 's1').at(-1)).toMatchObject({ profileId: 'p5', points: -2, rank: 5 });
    expect(playerStats(records, 'p4', 'all', sessions)).toMatchObject({ duelWins: 1, duelLosses: 0, adjustmentPoints: 2,
      roleCounts: { duelist: 1, ghost: 0, lover: 0, revenger: 0 } });
    expect(playerStats(records, 'p5', 'all', sessions)).toMatchObject({ points: -2, duelLosses: 1, adjustmentPoints: -2 });
    expect(playerStats(records, 'p1', 'all', sessions).roleCounts.ghost).toBe(1);
  });

  it('honors custom scores in draws and validates both duelist settings', () => {
    const custom = { ...legacyScoring, duelistWin: 0, duelistLoss: -4 };
    const db = updateSessionScoring(data(), 's1', custom);
    for (const key of ['duelistWin', 'duelistLoss']) {
      expect(() => updateSessionScoring(db, 's1', { ...custom, [key]: 1.5 })).toThrow();
    }
    const { records, sessions } = finalizeGame(db, { ...finished(), winner: 'draw' }, NOW).data;
    expect(records[0]?.status).toBe('draw');
    expect(records[0]?.players.map(p => p.totalPoints)).toEqual([0, 0, 0, 0, -4]);
    expect(playerStats(records, 'p4', 'all', sessions)).toMatchObject({ duelWins: 1, adjustmentPoints: 0, wins: 0 });
  });

  it('skips adjustments for abandoned games and unresolved or tied duels', () => {
    const game = finished();
    const abandoned: GameState = { ...game, phase: { kind: 'abandoned' }, winner: null };
    for (const state of [abandoned, { ...game, duelOutcome: undefined }, { ...game, duelOutcome: { none: true } as const }]) {
      const { records } = finalizeGame(data(), state, NOW).data;
      expect(records[0]?.players.every(p => p.adjustments.length === 0 && p.totalPoints === p.basePoints)).toBe(true);
    }
  });

  it('uses scoring defaults in older sessions without changing historical data', () => {
    const db = data();
    const old = { ...db, sessions: db.sessions.map(s => ({ ...s, scoring: legacyScoring })) };
    expect(withScoringDefaults(legacyScoring)).toEqual(DEFAULT_SCORING);
    const { records } = finalizeGame(old, finished(), NOW).data;
    expect(records[0]?.scoring).toEqual(DEFAULT_SCORING);
    expect(old.sessions[0]?.scoring).not.toHaveProperty('duelistWin');
    expect(old.records).toEqual([]);
  });

  it('keeps the enabled roles in the finished record independent of the live game', () => {
    const game = finished();
    const { records } = finalizeGame(data(), game, NOW).data;
    game.settings.specialRoles!.enabled.length = 0;
    expect(records[0]?.settings.specialRoles?.enabled).toEqual(['mrmeme']);
  });
});

it('migrates the v1 state while preserving the pending guess and the current round', () => {
  const pending = act(inDiscussion('ccccw'), { type: 'eliminate', profileId: 'p5' }).state;
  const { activeRoles: _roles, revengerUsed: _used, memePerformerId: _id, memePerformers: _history, ...classic } = pending;
  const v1 = { ...classic, schemaVersion: 1 };
  const migrated = migrateGameState(v1);
  expect(migrated).toEqual(pending);
  expect(v1.schemaVersion).toBe(1);
  expect(act(migrated, { type: 'mrwhite_guess', profileId: 'p5', correct: false }).state.winner).toBe('civilian');
});
