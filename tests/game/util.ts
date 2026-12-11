import { seededRng } from '../../src/core/rng';
import { applyAction, createGame } from '../../src/core/game';
import type { Faction, GameAction, GameSettings, GameState } from '../../src/core/game';
import { DEFAULT_GAME_SETTINGS } from '../../src/core/game';

export const NOW = '2026-12-11T12:00:00.000Z';
export const ctx = (seed = 1) => ({ rng: seededRng(seed), now: NOW });

export function ids(n: number): { profileId: string; name: string }[] {
  return Array.from({ length: n }, (_, i) => ({ profileId: `p${i + 1}`, name: `Player ${i + 1}` }));
}

export function newGame(n: number, settings: Partial<GameSettings> = {}, seed = 7, sessionId: string | null = null): GameState {
  return createGame({
    gameId: 'g1',
    sessionId,
    players: ids(n),
    settings: { ...DEFAULT_GAME_SETTINGS, ...settings },
    pair: { pairId: 'pair1', wordA: 'Cat', wordB: 'Dog', category: 'Animals', difficulty: 'easy' },
    rng: seededRng(seed),
    now: NOW,
  });
}

/** Force factions by seat (and matching words) for deterministic scenarios. */
export function rig(state: GameState, factions: Faction[]): GameState {
  return {
    ...state,
    players: state.players.map((p, i) => {
      const faction = factions[i] as Faction;
      return {
        ...p,
        faction,
        word: faction === 'civilian' ? state.pair.civilianWord : faction === 'undercover' ? state.pair.undercoverWord : null,
      };
    }),
  };
}

export function act(state: GameState, action: GameAction, seed = 3) {
  return applyAction(state, action, ctx(seed));
}

/** Run through the reveal phase to discussion. */
export function toDiscussion(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < s.players.length; i++) {
    s = act(s, { type: 'reveal_show' }).state;
    s = act(s, { type: 'reveal_hide_next' }).state;
  }
  return s;
}

/** Rigged game already in discussion. F = faction letters: c/u/w. */
export function inDiscussion(letters: string, settings: Partial<GameSettings> = {}): GameState {
  const map: Record<string, Faction> = { c: 'civilian', u: 'undercover', w: 'mrwhite' };
  const factions = [...letters].map((l) => map[l] as Faction);
  // Rigged factions may be arbitrary; create with a valid setup, then override.
  const base = newGame(factions.length, { undercoverCount: 1, mrWhiteCount: 0, ...settings }, 5);
  return toDiscussion(rig(base, factions));
}
