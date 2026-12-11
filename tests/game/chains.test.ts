import { describe, expect, it } from 'vitest';
import { alivePlayers, publicView, resolvePending, type GamePlayer, type GameState } from '../../src/core/game';
import { act, ctx, inDiscussion } from './util';

function seats(factions: string, roles: GameState['activeRoles'], assignments: Record<string, Pick<GamePlayer, 'role' | 'partnerId'>>) {
  const s = inDiscussion(factions);
  return { ...s, activeRoles: roles, players: s.players.map(p => ({ ...p, ...assignments[p.profileId] })) };
}
const vote = (s: GameState, profileId: string) => act(s, { type: 'eliminate', profileId }).state;
const guess = (s: GameState, profileId: string, correct: boolean) => act(s, { type: 'mrwhite_guess', profileId, correct }).state;
const pick = (s: GameState, profileId: string, targetId: string | null) => act(s, { type: 'revenger_pick', profileId, targetId }).state;

describe('elimination sequences', () => {
  it('drains automatic cross-faction lover eliminations exactly once, before either guess or victory', () => {
    const s = seats('wcccu', ['lovers'], {
      p1: { role: 'lover', partnerId: 'p5' }, p5: { role: 'lover', partnerId: 'p1' },
    });
    const out = vote(s, 'p5');
    expect(out.eliminations).toEqual([
      { order: 1, round: 1, profileId: 'p5', cause: 'vote' },
      { order: 2, round: 1, profileId: 'p1', cause: 'lovers', triggeredBy: 'p5' },
    ]);
    expect(out.winner).toBeNull();
    expect(out.pending).toEqual([{ kind: 'mrwhite_guess', profileId: 'p1' }]);
    expect(vote(out, 'p5')).toBe(out);
    expect(guess(out, 'p1', false).winner).toBe('civilian');
  });

  it('resumes a Revenger pick, eliminates both lovers, then takes their guesses FIFO', () => {
    const start = seats('wwwcc', ['revenger', 'lovers'], {
      p1: { role: 'revenger' }, p2: { role: 'lover', partnerId: 'p3' }, p3: { role: 'lover', partnerId: 'p2' },
    });
    const first = vote(start, 'p1');
    expect(first.pending).toEqual([
      { kind: 'mrwhite_guess', profileId: 'p1' }, { kind: 'revenger_pick', profileId: 'p1' },
    ]);
    expect(() => pick(first, 'p1', 'p2')).toThrow();
    const interrupted = guess(first, 'p1', false);
    const resumed: GameState = JSON.parse(JSON.stringify(interrupted));
    for (const invalid of [null, 'p1', 'absent']) expect(() => pick(resumed, 'p1', invalid)).toThrow();
    expect(() => pick(resumed, 'p4', 'p2')).toThrow();
    const chain = pick(resumed, 'p1', 'p2');
    expect(chain).toEqual(pick(interrupted, 'p1', 'p2'));
    expect(chain).toMatchObject({
      revengerUsed: true, winner: null, round: 1,
      eliminations: [
        { cause: 'vote', order: 1 }, { cause: 'revenge', order: 2, profileId: 'p2', triggeredBy: 'p1' },
        { cause: 'lovers', order: 3, profileId: 'p3', triggeredBy: 'p2' },
      ],
      pending: [{ kind: 'mrwhite_guess', profileId: 'p2' }, { kind: 'mrwhite_guess', profileId: 'p3' }],
    });
    expect(() => pick(chain, 'p1', 'p4')).toThrow();
    expect(() => guess(chain, 'p3', true)).toThrow();
    expect(guess(guess(chain, 'p2', false), 'p3', false).winner).toBe('civilian');
    expect(guess(chain, 'p2', true)).toMatchObject({ winner: 'mrwhite', pending: [] });
    expect(guess(first, 'p1', true)).toMatchObject({ winner: 'mrwhite', pending: [], revengerUsed: false });
  });

  it('holds faction victory until revenge resolves, and rejects an earlier casualty as a target', () => {
    const start = seats('ccccu', ['revenger', 'lovers'], {
      p5: { role: 'revenger' }, p2: { role: 'lover', partnerId: 'p3' }, p3: { role: 'lover', partnerId: 'p2' },
    });
    const pending = vote(vote(start, 'p1'), 'p5');
    expect(pending.winner).toBeNull();
    expect(() => pick(pending, 'p5', 'p1')).toThrow();
    const done = pick(pending, 'p5', 'p2');
    expect(done.winner).toBe('civilian');
    expect(alivePlayers(done).map(p => p.profileId)).toEqual(['p4']);
  });

  it('draws when revenge eliminates the final two lovers', () => {
    const start = seats('ccccw', ['revenger', 'lovers'], {
      p3: { role: 'revenger' }, p4: { role: 'lover', partnerId: 'p5' }, p5: { role: 'lover', partnerId: 'p4' },
    });
    const pending = vote(vote(vote(start, 'p1'), 'p2'), 'p3');
    const chain = pick(pending, 'p3', 'p4');
    expect(alivePlayers(chain)).toEqual([]);
    expect(guess(chain, 'p5', false).winner).toBe('draw');
  });

  it('auto-resolves revenge when there are no surviving targets', () => {
    const s = seats('ccccw', ['revenger'], { p5: { role: 'revenger' } });
    const last = { ...s, players: s.players.map((p, i) => i < 4 ? { ...p, eliminatedAtOrder: i + 1 } : p) };
    const pending = vote(last, 'p5');
    const done = guess(pending, 'p5', false);
    expect(done).toMatchObject({ pending: [], revengerUsed: true, winner: 'draw' });
    // Explicit null also works for a restored picker with no valid targets.
    expect(pick({ ...pending, pending: pending.pending.slice(1) }, 'p5', null)).toMatchObject({
      pending: [], revengerUsed: true, winner: 'draw',
    });
  });

  it('exposes the eliminated Ghost publicly, excludes them from victory, and ignores duplicate votes', () => {
    const s = seats('ccccu', ['ghost'], { p1: { role: 'ghost' } });
    expect(publicView(s).players[0]?.ghost).toBeUndefined();
    const ghost = vote(s, 'p1');
    expect(publicView(ghost).players[0]).toMatchObject({ ghost: true, alive: false });
    expect(vote(ghost, 'p1')).toBe(ghost);
    expect(vote(vote(ghost, 'p2'), 'p3').winner).toBe('undercover');
  });
});

describe('duel settlement', () => {
  const duel = () => seats('ccccw', ['duelists'], {
    p1: { role: 'duelist', partnerId: 'p5' }, p5: { role: 'duelist', partnerId: 'p1' },
  });
  it('settles once and preserves the outcome when the winning duelist dies later', () => {
    const first = vote(duel(), 'p1');
    expect(first.duelOutcome).toEqual({ winnerId: 'p5', loserId: 'p1', order: 1 });
    expect(guess(vote(first, 'p5'), 'p5', false).duelOutcome).toEqual(first.duelOutcome);
  });
  it('does not settle an interrupted sequence or a game where both rivals survive', () => {
    const pending = vote(duel(), 'p5');
    expect(pending.duelOutcome).toBeUndefined();
    expect(guess(pending, 'p5', true).duelOutcome).toBeUndefined();
    const s = seats('ccccu', ['duelists'], {
      p1: { role: 'duelist', partnerId: 'p2' }, p2: { role: 'duelist', partnerId: 'p1' },
    });
    expect(vote(s, 'p5').duelOutcome).toBeUndefined();
  });
  it('settles a sequence containing both duelist casualties without awarding either', () => {
    // With disjoint roles, current triggers cannot kill both rivals in one vote.
    // Exercise the sequence boundary directly with two recorded casualties.
    const s = vote(duel(), 'p5');
    const both: GameState = { ...s, players: s.players.map(p => p.profileId === 'p1' ? { ...p, eliminatedAtOrder: 2 } : p),
      eliminations: [...s.eliminations, { profileId: 'p1', order: 2, round: 1, cause: 'revenge', triggeredBy: 'p5' }],
      pending: [] };
    expect(resolvePending(both, ctx()).duelOutcome).toEqual({ none: true });
  });
});
