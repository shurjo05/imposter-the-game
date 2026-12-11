import type { Rng } from '../rng';
import { findPlayer } from './helpers';
import { completePending, enqueuePending, finishGame, pickStartingPlayer, resolvePending } from './resolution';
import type { EliminationEvent, GameAction, GameState } from './types';
import { GameRuleError } from './types';

export type Effect =
  /** Persist the word-history update BEFORE displaying the word. Emitted exactly once per game. */
  | { type: 'consume_pair' }
  /** Game reached a terminal phase (finished or abandoned): finalize the record. */
  | { type: 'game_over' };

export interface ActionContext {
  rng: Rng;
  now: string;
}

export interface ActionResult {
  state: GameState;
  effects: Effect[];
}

function isTerminal(state: GameState): boolean {
  return state.phase.kind === 'finished' || state.phase.kind === 'abandoned';
}

function withGameOver(before: GameState, after: GameState, effects: Effect[]): ActionResult {
  if (!isTerminal(before) && isTerminal(after)) effects.push({ type: 'game_over' });
  return { state: after, effects };
}

export function applyAction(state: GameState, action: GameAction, ctx: ActionContext): ActionResult {
  switch (action.type) {
    case 'reveal_show':
      return revealShow(state);
    case 'reveal_hide_next':
      return revealHideNext(state, ctx);
    case 'eliminate':
      return eliminate(state, action.profileId, ctx);
    case 'mrwhite_guess':
      return mrWhiteGuess(state, action.profileId, action.correct, ctx);
    case 'abandon':
      return abandon(state, ctx);
  }
}

function revealShow(state: GameState): ActionResult {
  const phase = state.phase;
  if (phase.kind !== 'reveal') throw new GameRuleError('Not in the reveal phase.');
  if (phase.revealed) return { state, effects: [] };
  const player = state.players[phase.index];
  if (!player) throw new GameRuleError('Invalid reveal index.');
  const effects: Effect[] = [];
  let pairConsumed = state.pairConsumed;
  if (player.faction !== 'mrwhite' && !pairConsumed) {
    pairConsumed = true;
    effects.push({ type: 'consume_pair' });
  }
  return { state: { ...state, pairConsumed, phase: { ...phase, revealed: true } }, effects };
}

function revealHideNext(state: GameState, ctx: ActionContext): ActionResult {
  const phase = state.phase;
  if (phase.kind !== 'reveal') throw new GameRuleError('Not in the reveal phase.');
  if (!phase.revealed) throw new GameRuleError('Show the word before moving on.');
  if (phase.index + 1 < state.players.length) {
    return { state: { ...state, phase: { kind: 'reveal', index: phase.index + 1, revealed: false } }, effects: [] };
  }
  const discussion: GameState = { ...state, phase: { kind: 'discussion' } };
  return { state: { ...discussion, startingPlayerId: pickStartingPlayer(discussion, ctx.rng) }, effects: [] };
}

function eliminate(state: GameState, profileId: string, ctx: ActionContext): ActionResult {
  if (state.phase.kind !== 'discussion') throw new GameRuleError('Eliminations happen during discussion.');
  const target = findPlayer(state, profileId);
  if (!target) throw new GameRuleError('Unknown player.');
  if (target.eliminatedAtOrder !== null) throw new GameRuleError('Player is already eliminated.');

  const order = state.eliminations.length + 1;
  const event: EliminationEvent = { order, round: state.round, profileId, cause: 'vote' };
  let next: GameState = {
    ...state,
    players: state.players.map((p) => (p.profileId === profileId ? { ...p, eliminatedAtOrder: order } : p)),
    eliminations: [...state.eliminations, event],
  };
  if (target.faction === 'mrwhite') next = enqueuePending(next, { kind: 'mrwhite_guess', profileId });
  return withGameOver(state, resolvePending(next, ctx), []);
}

function mrWhiteGuess(state: GameState, profileId: string, correct: boolean, ctx: ActionContext): ActionResult {
  if (state.phase.kind !== 'resolving') throw new GameRuleError('No guess is pending.');
  const pending = state.pending.find((p) => p.kind === 'mrwhite_guess' && p.profileId === profileId);
  if (!pending) throw new GameRuleError('That player has no pending guess.');
  const elimination = state.eliminations.find((e) => e.profileId === profileId);
  const guessed: GameState = {
    ...state,
    guesses: [...state.guesses, { profileId, correct, order: elimination ? elimination.order : 0 }],
  };
  if (correct) return withGameOver(state, finishGame(guessed, 'mrwhite', ctx.now), []);
  const remaining = completePending(guessed, (p) => p.kind === 'mrwhite_guess' && p.profileId === profileId);
  return withGameOver(state, resolvePending(remaining, ctx), []);
}

function abandon(state: GameState, ctx: ActionContext): ActionResult {
  if (isTerminal(state)) throw new GameRuleError('The game is already over.');
  const next: GameState = { ...state, pending: [], phase: { kind: 'abandoned' }, winner: null, finishedAt: ctx.now };
  return withGameOver(state, next, []);
}
