import type { Faction, GamePlayer, GameState, RoleType, Winner } from './types';

export const GAME_STATE_SCHEMA_VERSION = 2;

/** Upgrade a v1 save, including app-owned fields and an in-flight Mr. White guess. */
export function migrateGameState<T extends object>(v1: T) {
  return { ...v1, schemaVersion: GAME_STATE_SCHEMA_VERSION, activeRoles: [] as RoleType[],
    revengerUsed: false, memePerformerId: null, memePerformers: [] as string[] };
}

export function alivePlayers(state: GameState): GamePlayer[] {
  return state.players.filter((p) => p.eliminatedAtOrder === null);
}

export function findPlayer(state: GameState, profileId: string): GamePlayer | undefined {
  return state.players.find((p) => p.profileId === profileId);
}

export interface PublicPlayerView {
  ghost?: boolean;
  profileId: string;
  name: string;
  alive: boolean;
  /** Only present for eliminated players when `revealEliminatedFaction` is on. */
  faction?: Faction;
}

export interface PublicGameView {
  memePerformerId: string | null;
  gameId: string;
  round: number;
  phase: GameState['phase'];
  startingPlayerId: string | null;
  players: PublicPlayerView[];
  winner: Winner | null;
}

/** Display-safe projection: never exposes words, and factions only for the eliminated (if enabled). */
export function publicView(state: GameState): PublicGameView {
  return {
    gameId: state.gameId,
    round: state.round,
    phase: state.phase,
    startingPlayerId: state.startingPlayerId,
    memePerformerId: state.memePerformerId,
    winner: state.winner,
    players: state.players.map((p) => {
      const alive = p.eliminatedAtOrder === null;
      const view: PublicPlayerView = { profileId: p.profileId, name: p.name, alive };
      if (p.ghost) view.ghost = true;
      if (!alive && state.settings.revealEliminatedFaction) view.faction = p.faction;
      return view;
    }),
  };
}

export function privateRoleInfo(state: GameState, profileId: string):
    { roleName: string; description: string; partnerName?: string } | null {
  const player = findPlayer(state, profileId);
  switch (player?.role) {
    case 'lover':
    case 'duelist': {
      const partner = state.players.find(p => p.profileId === player.partnerId);
      if (!partner) return null;
      const partnerName = partner.name;
      return player.role === 'lover'
        ? { roleName: 'Lover', partnerName, description: `Lover. You are in love with ${partnerName}. If either of you is eliminated, the other goes too. Your factions may differ.` }
        : { roleName: 'Duelist', partnerName, description: `Duelist. Your rival is ${partnerName}. Outlast them: +2 if they fall first, −2 if you do.` };
    }
    case 'revenger':
      return { roleName: 'Revenger', description: 'Revenger. When you are eliminated, you take one surviving player down with you.' };
    case 'ghost':
      return { roleName: 'Ghost', description: 'Ghost. If you are eliminated, you keep discussing and voting.' };
    default:
      return null;
  }
}
