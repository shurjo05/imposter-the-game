import type { EliminationEvent, PlayerRole, RoleType } from '../core/game';

export const roleRules = [
  { type: 'lovers', name: 'Lovers', rule: 'If either lover is eliminated, their partner leaves too, even across factions.' },
  { type: 'revenger', name: 'Revenger', rule: 'When eliminated, the Revenger takes one surviving player with them.' },
  { type: 'ghost', name: 'Ghost', rule: 'Once eliminated, the Ghost still talks and votes.' },
  { type: 'duelists', name: 'Duelists', rule: 'Outlast your rival to earn the duel adjustment. If both fall in the same round, neither scores for the duel.' },
  { type: 'mrmeme', name: 'Mr. Meme', rule: 'Each round, one surviving player gives their clue by miming in silence.' },
] as const satisfies readonly { type: RoleType; name: string; rule: string }[];

export const roleNames: Record<PlayerRole, string> = {
  lover: 'Lover', revenger: 'Revenger', ghost: 'Ghost', duelist: 'Duelist',
};

export function signedPoints(points: number) {
  if (points === 0) return '0';
  return (points < 0 ? '−' : '+') + Math.abs(points);
}

type Roster = readonly { profileId: string; name: string }[];
export function playerName(players: Roster, id: string | undefined) {
  return players.find(p => p.profileId === id)?.name ?? 'another player';
}

export function eliminationCause(event: EliminationEvent, players: Roster) {
  switch (event.cause) {
    case 'vote': return 'Voted out';
    case 'lovers': return 'Followed ' + playerName(players, event.triggeredBy);
    case 'revenge': return 'Taken by ' + playerName(players, event.triggeredBy);
    case 'chain': return 'Eliminated in a chain';
  }
}
