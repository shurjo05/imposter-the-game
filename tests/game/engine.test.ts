import { describe, expect, it } from 'vitest';
import { GameRuleError, alivePlayers, publicView } from '../../src/core/game';
import type { GameState } from '../../src/core/game';
import { act, inDiscussion, newGame, rig, toDiscussion } from './util';

const elim = (s: GameState, id: string) => act(s, { type: 'eliminate', profileId: id });

describe('reveal flow', () => {
  it('emits consume_pair exactly once, at the first non-Mr.White reveal_show', () => {
    let s = rig(newGame(5, { undercoverCount: 1, mrWhiteCount: 1 }), ['civilian', 'undercover', 'mrwhite', 'civilian', 'civilian']);
    let count = 0;
    for (let i = 0; i < 5; i++) {
      const r = act(s, { type: 'reveal_show' });
      count += r.effects.filter((e) => e.type === 'consume_pair').length;
      s = act(r.state, { type: 'reveal_hide_next' }).state;
    }
    expect(count).toBe(1);
    expect(s.pairConsumed).toBe(true);
    expect(s.phase.kind).toBe('discussion');
  });

  it('does not consume the pair when Mr. White reveals first', () => {
    const s = rig(newGame(5, { undercoverCount: 1, mrWhiteCount: 1 }), ['mrwhite', 'civilian', 'undercover', 'civilian', 'civilian']);
    const r1 = act(s, { type: 'reveal_show' });
    expect(r1.effects).toEqual([]);
    expect(r1.state.pairConsumed).toBe(false);
    const r2 = act(act(r1.state, { type: 'reveal_hide_next' }).state, { type: 'reveal_show' });
    expect(r2.effects).toEqual([{ type: 'consume_pair' }]);
  });

  it('repeating reveal_show is a no-op', () => {
    const s = newGame(3);
    const r1 = act(s, { type: 'reveal_show' });
    expect(r1.effects).toHaveLength(1);
    const r2 = act(r1.state, { type: 'reveal_show' });
    expect(r2.effects).toEqual([]);
    expect(r2.state).toEqual(r1.state);
  });

  it('cannot advance before showing, nor eliminate during reveal', () => {
    const s = newGame(3);
    expect(() => act(s, { type: 'reveal_hide_next' })).toThrow(GameRuleError);
    expect(() => elim(s, 'p1')).toThrow(GameRuleError);
  });

  it('picks the first seat when random starting player is off, a survivor otherwise', () => {
    const fixed = toDiscussion(newGame(5, { randomStartingPlayer: false }));
    expect(fixed.startingPlayerId).toBe('p1');
    const random = toDiscussion(newGame(5, { randomStartingPlayer: true }));
    expect(random.players.some((p) => p.profileId === random.startingPlayerId)).toBe(true);
  });

  it('is pure: inputs are not mutated', () => {
    const s = newGame(3);
    const snap = JSON.stringify(s);
    act(s, { type: 'reveal_show' });
    expect(JSON.stringify(s)).toBe(snap);
  });
});

describe('elimination and victory', () => {
  it('civilians win when the only undercover is voted out', () => {
    const s = inDiscussion('ccccu');
    const r = elim(s, 'p5');
    expect(r.state.phase.kind).toBe('finished');
    expect(r.state.winner).toBe('civilian');
    expect(r.effects).toEqual([{ type: 'game_over' }]);
    expect(r.state.eliminations[0]).toMatchObject({ order: 1, round: 1, cause: 'vote', profileId: 'p5' });
  });

  it('continues into a new round with a new starting player when nobody wins yet', () => {
    const s = inDiscussion('cccccu', { randomStartingPlayer: false });
    const r = elim(s, 'p1');
    expect(r.state.phase.kind).toBe('discussion');
    expect(r.state.round).toBe(2);
    expect(r.state.startingPlayerId).toBe('p2');
    expect(r.effects).toEqual([]);
  });

  it('undercover wins when U >= C', () => {
    let s = inDiscussion('ccuu'.slice(0, 3) + 'c'); // c c u c  -> rig: 3C 1U
    s = elim(s, 'p1').state; // 2C 1U
    const r = elim(s, 'p2'); // 1C 1U
    expect(r.state.winner).toBe('undercover');
  });

  it('Mr. White alive blocks an undercover win', () => {
    // 4C... use ccuw + extra: c c c u w  -> eliminate two civilians: 1C 1U 1W
    let s = inDiscussion('cccuw');
    s = elim(s, 'p1').state; // 2C,1U,1W
    const r = elim(s, 'p2'); // 1C,1U,1W -> continues
    expect(r.state.winner).toBeNull();
    expect(r.state.phase.kind).toBe('discussion');
    const r2 = elim(r.state, 'p3'); // 0C,1U,1W -> still continues
    expect(r2.state.winner).toBeNull();
    expect(r2.state.phase.kind).toBe('discussion');
  });

  it('eliminating dead or unknown players throws', () => {
    const s = elim(inDiscussion('cccccu'), 'p1').state;
    expect(() => elim(s, 'p1')).toThrow(GameRuleError);
    expect(() => elim(s, 'nobody')).toThrow(GameRuleError);
  });

  it('a civilian win does not need Mr. White to be gone first (W=0,U=0)', () => {
    const r = elim(inDiscussion('ccccu'), 'p5');
    expect(r.state.winner).toBe('civilian');
  });
});

describe('Mr. White', () => {
  it('eliminating Mr. White enters resolving with a pending guess', () => {
    const r = elim(inDiscussion('ccccw'), 'p5');
    expect(r.state.phase.kind).toBe('resolving');
    expect(r.state.pending).toEqual([{ kind: 'mrwhite_guess', profileId: 'p5' }]);
    expect(r.state.winner).toBeNull();
    expect(() => elim(r.state, 'p1')).toThrow(GameRuleError);
  });

  it('a correct guess wins immediately even if civilians would otherwise win', () => {
    const resolving = elim(inDiscussion('ccccw'), 'p5').state;
    const r = act(resolving, { type: 'mrwhite_guess', profileId: 'p5', correct: true });
    expect(r.state.phase.kind).toBe('finished');
    expect(r.state.winner).toBe('mrwhite');
    expect(r.state.guesses).toEqual([{ profileId: 'p5', correct: true, order: 1 }]);
    expect(r.state.pending).toEqual([]);
    expect(r.effects).toEqual([{ type: 'game_over' }]);
  });

  it('a wrong guess continues resolution (civilians win here)', () => {
    const resolving = elim(inDiscussion('ccccw'), 'p5').state;
    const r = act(resolving, { type: 'mrwhite_guess', profileId: 'p5', correct: false });
    expect(r.state.winner).toBe('civilian');
    expect(r.state.guesses[0]?.correct).toBe(false);
  });

  it('a wrong guess can lead to another round', () => {
    const resolving = elim(inDiscussion('cccuw'), 'p5').state;
    const r = act(resolving, { type: 'mrwhite_guess', profileId: 'p5', correct: false });
    expect(r.state.phase.kind).toBe('discussion');
    expect(r.state.round).toBe(2);
  });

  it('only the pending profile may guess, and only while resolving', () => {
    const s = inDiscussion('ccccw');
    expect(() => act(s, { type: 'mrwhite_guess', profileId: 'p5', correct: true })).toThrow(GameRuleError);
    const resolving = elim(s, 'p5').state;
    expect(() => act(resolving, { type: 'mrwhite_guess', profileId: 'p1', correct: true })).toThrow(GameRuleError);
  });

  it('Mr. White sole survivor wins', () => {
    // c c w w? use: c c c w + u: eliminate everyone but W. Setup c u w with 3 players: W-only style
    let s = inDiscussion('cccuw'); // 3C 1U 1W
    s = elim(s, 'p4').state; // U out; C=3,W=1 -> continue
    s = elim(s, 'p1').state;
    s = elim(s, 'p2').state; // C=1,W=1
    expect(s.winner).toBeNull();
    const r = elim(s, 'p3'); // W alone
    expect(r.state.winner).toBe('mrwhite');
  });

  it('two Mr. Whites alone continue', () => {
    let s = inDiscussion('cccww');
    s = elim(s, 'p1').state;
    s = elim(s, 'p2').state;
    const r = elim(s, 'p3'); // only 2 W alive
    expect(r.state.winner).toBeNull();
    expect(r.state.phase.kind).toBe('discussion');
    const r2 = elim(r.state, 'p4'); // W out -> pending guess
    expect(r2.state.phase.kind).toBe('resolving');
    const r3 = act(r2.state, { type: 'mrwhite_guess', profileId: 'p4', correct: false });
    expect(r3.state.winner).toBe('mrwhite'); // sole survivor
  });

  it('draws when nobody is left alive', () => {
    // Only reachable via direct state construction; evaluate through the engine.
    const s = inDiscussion('ccccu');
    const dead: GameState = {
      ...s,
      players: s.players.map((p, i) => (i === 0 ? p : { ...p, eliminatedAtOrder: i })),
      eliminations: [],
    };
    // p1 is the only civilian alive; eliminating them leaves nobody -> draw
    const r = elim(dead, 'p1');
    expect(r.state.winner).toBe('draw');
    expect(alivePlayers(r.state)).toHaveLength(0);
  });
});

describe('abandon', () => {
  it('works before the first reveal without consuming the pair', () => {
    const r = act(newGame(4), { type: 'abandon' });
    expect(r.state.phase.kind).toBe('abandoned');
    expect(r.state.winner).toBeNull();
    expect(r.state.pairConsumed).toBe(false);
    expect(r.effects).toEqual([{ type: 'game_over' }]);
  });

  it('after the first reveal keeps pairConsumed', () => {
    const shown = act(newGame(4), { type: 'reveal_show' }).state;
    const r = act(shown, { type: 'abandon' });
    expect(r.state.pairConsumed).toBe(true);
    expect(r.state.phase.kind).toBe('abandoned');
  });

  it('works mid-resolution and refuses once over', () => {
    const resolving = elim(inDiscussion('ccccw'), 'p5').state;
    const r = act(resolving, { type: 'abandon' });
    expect(r.state.pending).toEqual([]);
    expect(() => act(r.state, { type: 'abandon' })).toThrow(GameRuleError);
    const done = elim(inDiscussion('ccccu'), 'p5').state;
    expect(() => act(done, { type: 'abandon' })).toThrow(GameRuleError);
  });
});

describe('persistence and views', () => {
  it('survives a JSON round trip mid-game', () => {
    let s = inDiscussion('cccuw');
    s = elim(s, 'p1').state;
    const resolving = elim(s, 'p5').state;
    const restored = JSON.parse(JSON.stringify(resolving)) as GameState;
    expect(restored).toEqual(resolving);
    const a = act(resolving, { type: 'mrwhite_guess', profileId: 'p5', correct: false }, 9);
    const b = act(restored, { type: 'mrwhite_guess', profileId: 'p5', correct: false }, 9);
    expect(b.state).toEqual(a.state);
  });

  it('publicView hides words and living factions', () => {
    const s = elim(inDiscussion('cccuw'), 'p1').state;
    const v = publicView(s);
    expect(JSON.stringify(v)).not.toContain(s.pair.civilianWord);
    expect(v.players[0]).toMatchObject({ profileId: 'p1', alive: false, faction: 'civilian' });
    expect(v.players[1]?.faction).toBeUndefined();
    const hidden = publicView({ ...s, settings: { ...s.settings, revealEliminatedFaction: false } });
    expect(hidden.players[0]?.faction).toBeUndefined();
  });
});
