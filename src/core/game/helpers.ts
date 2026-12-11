import type { Faction, GamePlayer, GameState, Winner } from './types';

export const GAME_STATE_SCHEMA_VERSION = 1;

export function alivePlayers(state: GameState): GamePlayer[] {
  return state.players.filter((p) => p.eliminatedAtOrder === null);
}

export function findPlayer(state: GameState, profileId: string): GamePlayer | undefined {
  return state.players.find((p) => p.profileId === profileId);
}

export interface PublicPlayerView {
  profileId: string;
  name: string;
  alive: boolean;
  /** Only present for eliminated players when `revealEliminatedFaction` is on. */
  faction?: Faction;
}

export interface PublicGameView {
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
    winner: state.winner,
    players: state.players.map((p) => {
      const alive = p.eliminatedAtOrder === null;
      const view: PublicPlayerView = { profileId: p.profileId, name: p.name, alive };
      if (!alive && state.settings.revealEliminatedFaction) view.faction = p.faction;
      return view;
    }),
  };
}
