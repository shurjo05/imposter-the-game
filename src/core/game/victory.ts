import type { GameState, Winner } from './types';

/**
 * Evaluate victory. Call ONLY when no pending actions remain.
 * Returns null when the game continues.
 *
 * C/U/W = alive civilians / undercover / Mr. White.
 *  - nobody alive                      -> draw
 *  - W=0,U=0,C>=1                      -> civilian
 *  - W=0,U>=1,U>=C                     -> undercover
 *  - C=0,U=0,W=1                       -> mrwhite (sole survivor)
 *  - anything else continues (including C=0 with W>=1: Mr. White blocks an Undercover win,
 *    and W>=2 alone can still eliminate each other)
 *  - Guard: alive players but no possible elimination (fewer than 2 alive without
 *    one of the rules above firing) -> draw. Unreachable by the rules above; kept so
 *    a future role can never leave the game stuck.
 */
export function evaluateVictory(state: GameState): Winner | null {
  let c = 0;
  let u = 0;
  let w = 0;
  for (const p of state.players) {
    if (p.eliminatedAtOrder !== null) continue;
    if (p.faction === 'civilian') c++;
    else if (p.faction === 'undercover') u++;
    else w++;
  }
  const alive = c + u + w;
  if (alive === 0) return 'draw';
  if (w === 0 && u === 0 && c >= 1) return 'civilian';
  if (w === 0 && u >= 1 && u >= c) return 'undercover';
  if (c === 0 && u === 0 && w === 1) return 'mrwhite';
  if (alive < 2) return 'draw';
  return null;
}
