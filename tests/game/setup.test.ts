import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_SETTINGS, GameRuleError, createGame, validateSetup } from '../../src/core/game';
import { seededRng } from '../../src/core/rng';
import { NOW, ids, newGame } from './util';

const s = (u: number, w: number) => ({ ...DEFAULT_GAME_SETTINGS, undercoverCount: u, mrWhiteCount: w });

describe('validateSetup', () => {
  it('accepts 3 players with 1 undercover', () => expect(validateSetup(3, s(1, 0))).toEqual([]));
  it('rejects 4 players with 1U + 1W (2 civilians is not a majority)', () => expect(validateSetup(4, s(1, 1)).length).toBeGreaterThan(0));
  it('accepts 5 players with 1U + 1W', () => expect(validateSetup(5, s(1, 1))).toEqual([]));
  it('rejects 4 players with 2U (no strict civilian majority)', () => expect(validateSetup(4, s(2, 0)).length).toBeGreaterThan(0));
  it('allows Mr. White-only games', () => expect(validateSetup(3, s(0, 1))).toEqual([]));
  it('rejects no non-civilians', () => expect(validateSetup(5, s(0, 0)).length).toBeGreaterThan(0));
  it('rejects player counts out of range', () => {
    expect(validateSetup(2, s(1, 0)).length).toBeGreaterThan(0);
    expect(validateSetup(21, s(1, 0)).length).toBeGreaterThan(0);
    expect(validateSetup(20, s(1, 0))).toEqual([]);
  });
  it('rejects negative and fractional counts', () => {
    expect(validateSetup(5, s(-1, 1)).length).toBeGreaterThan(0);
    expect(validateSetup(5, s(1.5, 0)).length).toBeGreaterThan(0);
  });
});

describe('createGame', () => {
  it('builds the initial state', () => {
    const g = newGame(5, { undercoverCount: 1, mrWhiteCount: 1 });
    expect(g.phase).toEqual({ kind: 'reveal', index: 0, revealed: false });
    expect(g.round).toBe(1);
    expect(g.pairConsumed).toBe(false);
    expect(g.players.map((p) => p.profileId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(g.players.filter((p) => p.faction === 'undercover')).toHaveLength(1);
    expect(g.players.filter((p) => p.faction === 'mrwhite')).toHaveLength(1);
    for (const p of g.players) {
      if (p.faction === 'mrwhite') expect(p.word).toBeNull();
      else expect(p.word).toBe(p.faction === 'civilian' ? g.pair.civilianWord : g.pair.undercoverWord);
    }
  });

  it('rejects duplicate profile ids and invalid setups', () => {
    const base = {
      gameId: 'g',
      sessionId: null,
      settings: DEFAULT_GAME_SETTINGS,
      pair: { pairId: 'x', wordA: 'a', wordB: 'b', category: 'c', difficulty: 'easy' as const },
      rng: seededRng(1),
      now: NOW,
    };
    expect(() => createGame({ ...base, players: [...ids(3).slice(0, 2), { profileId: 'p1', name: 'dup' }] })).toThrow(GameRuleError);
    expect(() => createGame({ ...base, players: ids(2) })).toThrow(GameRuleError);
  });

  it('assigns factions uniformly and orients the pair ~50/50 (20k seeded games)', () => {
    const n = 5;
    const games = 20000;
    const rng = seededRng(12345);
    const ucBySeat = Array<number>(n).fill(0);
    const mwBySeat = Array<number>(n).fill(0);
    let civilianIsA = 0;
    for (let i = 0; i < games; i++) {
      const g = createGame({
        gameId: `g${i}`,
        sessionId: null,
        players: ids(n),
        settings: { ...DEFAULT_GAME_SETTINGS, undercoverCount: 1, mrWhiteCount: 1 },
        pair: { pairId: 'x', wordA: 'A', wordB: 'B', category: 'c', difficulty: 'easy' },
        rng,
        now: NOW,
      });
      g.players.forEach((p, seat) => {
        if (p.faction === 'undercover') ucBySeat[seat] = (ucBySeat[seat] ?? 0) + 1;
        if (p.faction === 'mrwhite') mwBySeat[seat] = (mwBySeat[seat] ?? 0) + 1;
      });
      if (g.pair.civilianWord === 'A') civilianIsA++;
    }
    for (const c of ucBySeat) expect(Math.abs(c / games - 1 / n)).toBeLessThan(0.02);
    for (const c of mwBySeat) expect(Math.abs(c / games - 1 / n)).toBeLessThan(0.02);
    expect(Math.abs(civilianIsA / games - 0.5)).toBeLessThan(0.02);
  });
});
