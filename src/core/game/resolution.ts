import type { Rng } from '../rng';
import { pickOne } from '../rng';
import { alivePlayers, findPlayer } from './helpers';
import type { EliminationCause, EliminationEvent, GameState, PendingAction } from './types';
import { evaluateVictory } from './victory';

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

export function startDiscussion(state: GameState, rng: Rng): GameState {
  const next: GameState = { ...state, phase: { kind: 'discussion' }, startingPlayerId: pickStartingPlayer(state, rng) };
  if (!state.activeRoles.includes('mrmeme')) return next;
  const alive = alivePlayers(state);
  const eligible = alive.length > 1 ? alive.filter(p => p.profileId !== state.memePerformerId) : alive;
  const performer = pickOne(rng, eligible).profileId;
  return { ...next, memePerformerId: performer, memePerformers: [...state.memePerformers, performer] };
}

/** Drain automatic eliminations in this transition. Only interactions can suspend it. */
export function resolveElimination(state: GameState, profileId: string, cause: EliminationCause, triggeredBy?: string): GameState {
  const queue = [{ profileId, cause, triggeredBy }];
  let next = state;
  for (const item of queue) {
    const player = findPlayer(next, item.profileId);
    if (!player || player.eliminatedAtOrder !== null) continue;
    const order = next.eliminations.length + 1;
    const event: EliminationEvent = { order, round: state.round, profileId: player.profileId, cause: item.cause };
    if (item.triggeredBy !== undefined) event.triggeredBy = item.triggeredBy;
    const eliminated = { ...player, eliminatedAtOrder: order };
    if (player.role === 'ghost') eliminated.ghost = true;
    next = { ...next, players: next.players.map(p => p === player ? eliminated : p),
      eliminations: [...next.eliminations, event] };
    if (player.role === 'lover' && player.partnerId !== undefined) {
      queue.push({ profileId: player.partnerId, cause: 'lovers', triggeredBy: player.profileId });
    }
    if (player.faction === 'mrwhite') next = enqueuePending(next, { kind: 'mrwhite_guess', profileId: player.profileId });
    if (player.role === 'revenger' && !next.revengerUsed) {
      next = enqueuePending(next, { kind: 'revenger_pick', profileId: player.profileId });
    }
  }
  return next;
}

function settleDuel(state: GameState): GameState {
  if (state.duelOutcome || !state.activeRoles.includes('duelists')) return state;
  // One vote per round: its automatic and interactive eliminations share the round.
  const fallen = state.eliminations.filter(e => e.round === state.round && findPlayer(state, e.profileId)?.role === 'duelist');
  if (fallen.length === 2) return { ...state, duelOutcome: { none: true } };
  const loss = fallen[0];
  if (!loss) return state;
  const rivalId = findPlayer(state, loss.profileId)?.partnerId;
  const rival = state.players.find(p => p.profileId === rivalId);
  if (rival?.eliminatedAtOrder !== null) return state;
  return { ...state, duelOutcome: { winnerId: rival.profileId, loserId: loss.profileId, order: loss.order } };
}

export function finishGame(state: GameState, winner: GameState['winner'], now: string): GameState {
  return { ...state, pending: [], phase: { kind: 'finished' }, winner, finishedAt: now };
}

/** Advance after any change to the queue. Pure. */
export function resolvePending(state: GameState, ctx: { rng: Rng; now: string }): GameState {
  let next = state;
  while (next.pending.length > 0) {
    const first = next.pending[0]!;
    if (first.kind !== 'revenger_pick' || alivePlayers(next).some(p => p.profileId !== first.profileId)) {
      return { ...next, phase: { kind: 'resolving' } };
    }
    next = { ...next, revengerUsed: true, pending: next.pending.slice(1) };
  }
  next = settleDuel(next);
  const winner = evaluateVictory(next);
  if (winner !== null) return finishGame(next, winner, ctx.now);
  return startDiscussion({ ...next, round: next.round + 1 }, ctx.rng);
}
