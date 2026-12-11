import type { Rng } from '../rng';
import { pickOne } from '../rng';
import { alivePlayers } from './helpers';
import type { GameState, PendingAction } from './types';
import { evaluateVictory } from './victory';

/**
 * Elimination-resolution queue.
 *
 * Eliminations (and later: linked eliminations, revenge picks) enqueue
 * `PendingAction`s. Round advancement and victory evaluation only happen once the queue is
 * empty. Interactive items (e.g. `mrwhite_guess`) are completed by an action in engine.ts,
 * which removes the item (`completePending`) and calls `resolvePending` again.
 *
 * To add a chained effect: add a PendingAction kind in types.ts, enqueue it with
 * `enqueuePending` where the trigger happens, and handle its completing action in engine.ts.
 * A non-interactive effect can instead be processed inside the loop in `resolvePending`
 * (it may itself enqueue more items, e.g. an elimination that triggers another).
 */
export function enqueuePending(state: GameState, ...items: PendingAction[]): GameState {
  return { ...state, pending: [...state.pending, ...items] };
}

export function completePending(state: GameState, match: (p: PendingAction) => boolean): GameState {
  const idx = state.pending.findIndex(match);
  if (idx < 0) return state;
  return { ...state, pending: state.pending.filter((_, i) => i !== idx) };
}

export function pickStartingPlayer(state: GameState, rng: Rng): string | null {
  const alive = alivePlayers(state);
  if (alive.length === 0) return null;
  const chosen = state.settings.randomStartingPlayer ? pickOne(rng, alive) : (alive[0] ?? null);
  return chosen ? chosen.profileId : null;
}

export function finishGame(state: GameState, winner: GameState['winner'], now: string): GameState {
  return { ...state, pending: [], phase: { kind: 'finished' }, winner, finishedAt: now };
}

/** Advance after any change to the queue. Pure. */
export function resolvePending(state: GameState, ctx: { rng: Rng; now: string }): GameState {
  if (state.pending.length > 0) {
    return { ...state, phase: { kind: 'resolving' } };
  }
  const winner = evaluateVictory(state);
  if (winner !== null) return finishGame(state, winner, ctx.now);
  const next: GameState = { ...state, round: state.round + 1, phase: { kind: 'discussion' } };
  return { ...next, startingPlayerId: pickStartingPlayer(next, ctx.rng) };
}
