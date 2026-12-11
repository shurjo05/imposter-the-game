import { applyAction } from '../../src/core/game';
import type { GameState } from '../../src/core/game';
import { seededRng } from '../../src/core/rng';
import { emptyCompetitiveData, addProfile, startSession, finalizeGame } from '../../src/sessions';
import type { CompetitiveData, ScoringConfig } from '../../src/sessions';
import { NOW, inDiscussion } from '../game/util';

export function dataWith(names: string[], sessionId: string | null = 's1', scoring?: ScoringConfig): CompetitiveData {
  let d = emptyCompetitiveData();
  names.forEach((n, i) => {
    d = addProfile(d, { id: `p${i + 1}`, name: n, now: NOW });
  });
  if (sessionId) d = startSession(d, { id: sessionId, now: NOW, ...(scoring ? { scoring } : {}) });
  return d;
}


/**
 * Play a rigged game to completion by voting out `votes` in order (each must be alive),
 * answering Mr. White guesses with `guessCorrect`. Returns the final state.
 */
export function playGame(
  gameId: string,
  letters: string,
  votes: string[],
  opts: { sessionId?: string | null; guessCorrect?: boolean; finishedAt?: string } = {},
): GameState {
  let s = inDiscussion(letters);
  s = { ...s, gameId, sessionId: opts.sessionId === undefined ? 's1' : opts.sessionId };
  const ctx = { rng: seededRng(1), now: opts.finishedAt ?? NOW };
  for (const v of votes) {
    if (s.phase.kind === 'finished') break;
    s = applyAction(s, { type: 'eliminate', profileId: v }, ctx).state;
    if (s.phase.kind === 'resolving') {
      s = applyAction(s, { type: 'mrwhite_guess', profileId: v, correct: opts.guessCorrect ?? false }, ctx).state;
    }
  }
  return s;
}

export function abandoned(gameId: string, letters: string, sessionId: string | null = 's1'): GameState {
  const s = inDiscussion(letters);
  return applyAction({ ...s, gameId, sessionId }, { type: 'abandon' }, { rng: seededRng(1), now: NOW }).state;
}

export function finalize(d: CompetitiveData, s: GameState, now = NOW): CompetitiveData {
  return finalizeGame(d, s, now).data;
}
