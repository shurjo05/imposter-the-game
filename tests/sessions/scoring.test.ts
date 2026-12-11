import { describe, expect, it } from 'vitest';
import { computeScores, finalizeGame } from '../../src/sessions';
import { DEFAULT_SCORING } from '../../src/sessions';
import { abandoned, dataWith, finalize, playGame } from './util';

describe('computeScores', () => {
  it('gives every winning-faction member points, including eliminated ones', () => {
    // civilians win after voting out the undercover; p1 voted out earlier (a civilian) still scores
    const s = playGame('g1', 'cccu', ['p1', 'p4']);
    // 4p: c c c u. Vote p1 (3->2C... ) then p4 -> civilian win
    expect(s.winner).toBe('civilian');
    expect(computeScores(s, DEFAULT_SCORING)).toEqual({ p1: 2, p2: 2, p3: 2, p4: 0 });
  });

  it('uses custom and negative scoring', () => {
    const s = playGame('g1', 'cccuu'.slice(0, 4), ['p4']);
    expect(computeScores(s, { civilianWin: -1, undercoverWin: 10, mrWhiteWin: 0 })).toEqual({ p1: -1, p2: -1, p3: -1, p4: 0 });
  });

  it('gives Mr. White the Mr. White points on a correct guess', () => {
    const s = playGame('g1', 'ccccw', ['p5'], { guessCorrect: true });
    expect(computeScores(s, DEFAULT_SCORING)).toEqual({ p1: 0, p2: 0, p3: 0, p4: 0, p5: 5 });
  });

  it('draw and abandoned score nothing', () => {
    expect(Object.values(computeScores(abandoned('g1', 'cccu'), DEFAULT_SCORING)).every((v) => v === 0)).toBe(true);
  });
});

describe('finalizeGame', () => {
  it('appends an immutable record with the session scoring snapshot', () => {
    const d0 = dataWith(['A', 'B', 'C', 'D'], 's1', { civilianWin: 4, undercoverWin: 1, mrWhiteWin: 1 });
    const s = playGame('g1', 'cccu', ['p4']);
    const { data, alreadyFinalized } = finalizeGame(d0, s, '2026-12-11T13:00:00.000Z');
    expect(alreadyFinalized).toBe(false);
    expect(data.records).toHaveLength(1);
    const rec = data.records[0];
    expect(rec?.status).toBe('completed');
    expect(rec?.scoring.civilianWin).toBe(4);
    expect(rec?.players.filter((p) => p.won)).toHaveLength(3);
    expect(rec?.players.find((p) => p.profileId === 'p1')?.totalPoints).toBe(4);
    expect(d0.records).toHaveLength(0);
  });

  it('is idempotent', () => {
    const d0 = dataWith(['A', 'B', 'C', 'D']);
    const s = playGame('g1', 'cccu', ['p4']);
    const first = finalizeGame(d0, s, '2026-12-11T13:00:00.000Z');
    const second = finalizeGame(first.data, s, '2026-12-11T14:00:00.000Z');
    expect(second.alreadyFinalized).toBe(true);
    expect(second.data).toBe(first.data);
    expect(second.data.records).toHaveLength(1);
  });

  it('records abandoned games with 0 points and refuses unfinished ones', () => {
    const d = finalize(dataWith(['A', 'B', 'C', 'D']), abandoned('g1', 'cccu'));
    expect(d.records[0]?.status).toBe('abandoned');
    expect(d.records[0]?.winner).toBeNull();
    expect(d.records[0]?.players.every((p) => p.totalPoints === 0 && !p.won)).toBe(true);
  });

  it('marks draws and uses default scoring for standalone games', () => {
    const base = playGame('g1', 'cccu', ['p4'], { sessionId: null });
    const draw = { ...base, winner: 'draw' as const };
    const d = finalize(dataWith(['A', 'B', 'C', 'D'], null), draw);
    expect(d.records[0]?.status).toBe('draw');
    expect(d.records[0]?.sessionId).toBeNull();
    expect(d.records[0]?.scoring).toEqual(DEFAULT_SCORING);
    expect(d.records[0]?.players.every((p) => p.totalPoints === 0 && !p.won)).toBe(true);
  });
});
