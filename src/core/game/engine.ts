import type { Rng } from '../rng';
import { alivePlayers, findPlayer } from './helpers';
import { finishGame, resolveElimination, resolvePending, startDiscussion } from './resolution';
import type { GameAction, GameState, PendingAction } from './types';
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
    case 'revenger_pick':
      return revengerPick(state, action.profileId, action.targetId, ctx);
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
  return { state: startDiscussion(state, ctx.rng), effects: [] };
}

function eliminate(state: GameState, profileId: string, ctx: ActionContext): ActionResult {
  const target = findPlayer(state, profileId);
  if (!target) throw new GameRuleError('Unknown player.');
  if (target.eliminatedAtOrder !== null && state.activeRoles.length) return { state, effects: [] };
  if (state.phase.kind !== 'discussion') throw new GameRuleError('Eliminations happen during discussion.');
  if (target.eliminatedAtOrder !== null) throw new GameRuleError('Player is already eliminated.');
  const next = resolveElimination(state, profileId, 'vote');
  return withGameOver(state, resolvePending(next, ctx), []);
}

function takePending(state: GameState, kind: PendingAction['kind'], profileId: string): GameState {
  const first = state.pending[0];
  if (state.phase.kind !== 'resolving' || first?.kind !== kind || first.profileId !== profileId) {
    throw new GameRuleError('That action is not pending for this player.');
  }
  return { ...state, pending: state.pending.slice(1) };
}

function mrWhiteGuess(state: GameState, profileId: string, correct: boolean, ctx: ActionContext): ActionResult {
  const remaining = takePending(state, 'mrwhite_guess', profileId);
  const elimination = state.eliminations.find((e) => e.profileId === profileId);
  const guessed: GameState = {
    ...remaining,
    guesses: [...state.guesses, { profileId, correct, order: elimination ? elimination.order : 0 }],
  };
  if (correct) return withGameOver(state, finishGame(guessed, 'mrwhite', ctx.now), []);
  return withGameOver(state, resolvePending(guessed, ctx), []);
}

function revengerPick(state: GameState, profileId: string, targetId: string | null, ctx: ActionContext): ActionResult {
  const remaining = takePending(state, 'revenger_pick', profileId);
  if (state.revengerUsed) throw new GameRuleError('Revenge has already been used.');
  const targets = alivePlayers(state).filter(p => p.profileId !== profileId);
  if (targetId === null ? targets.length > 0 : !targets.some(p => p.profileId === targetId)) {
    throw new GameRuleError('Choose a surviving player for revenge.');
  }
  const used = { ...remaining, revengerUsed: true };
  const next = targetId === null ? used : resolveElimination(used, targetId, 'revenge', profileId);
  return withGameOver(state, resolvePending(next, ctx), []);
}

function abandon(state: GameState, ctx: ActionContext): ActionResult {
  if (isTerminal(state)) throw new GameRuleError('The game is already over.');
  const next: GameState = { ...state, pending: [], phase: { kind: 'abandoned' }, winner: null, finishedAt: ctx.now };
  return withGameOver(state, next, []);
}
