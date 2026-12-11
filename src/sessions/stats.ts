import type { Faction } from '../core/game/types';
import type {
  CompetitiveData,
  FactionStats,
  GameRecord,
  LeaderboardRow,
  PlayerProfile,
  PlayerStats,
  Session,
} from './types';

const FACTIONS: Faction[] = ['civilian', 'undercover', 'mrwhite'];

function counted(r: GameRecord): boolean {
  return r.status === 'completed' || r.status === 'draw';
}

function rate(wins: number, games: number): number | null {
  return games === 0 ? null : wins / games;
}

function latestName(records: readonly GameRecord[], profiles: readonly PlayerProfile[], id: string): string {
  const p = profiles.find((x) => x.id === id);
  if (p) return p.name;
  for (let i = records.length - 1; i >= 0; i--) {
    const pl = records[i]?.players.find((x) => x.profileId === id);
    if (pl) return pl.name;
  }
  return 'Unknown';
}

/** Ranks by points only (1,1,3); wins desc then name asc is a display tiebreak that never changes rank. */
export function leaderboard(
  records: readonly GameRecord[],
  profiles: readonly PlayerProfile[],
  sessionId: string,
): LeaderboardRow[] {
  const acc = new Map<string, { points: number; games: number; wins: number }>();
  for (const r of records) {
    if (r.sessionId !== sessionId || !counted(r)) continue;
    for (const p of r.players) {
      const a = acc.get(p.profileId) ?? { points: 0, games: 0, wins: 0 };
      a.points += p.totalPoints;
      a.games += 1;
      if (p.won) a.wins += 1;
      acc.set(p.profileId, a);
    }
  }
  const rows = [...acc.entries()].map(([profileId, a]) => ({
    profileId,
    name: latestName(records, profiles, profileId),
    points: a.points,
    games: a.games,
    wins: a.wins,
    winRate: rate(a.wins, a.games),
  }));
  rows.sort((x, y) => y.points - x.points || y.wins - x.wins || x.name.localeCompare(y.name));
  return rows.map((row) => {
    const first = rows.findIndex((o) => o.points === row.points);
    return { ...row, rank: first + 1 };
  });
}

export type StatsScope = { sessionId: string } | 'all';

/**
 * Stats for one player. Only completed/draw games count; standalone and abandoned games are excluded.
 * Scope 'all' = records whose session still exists in `sessions`.
 * A draw counts as a game (not a win) and breaks a win streak; sitting out a game does not.
 * `timesEliminatedFirst` counts only the elimination with order 1 and cause 'vote'
 * (chain eliminations are never "first").
 * currentStreak = streak at the end of the latest session the player played in (or the given session);
 * longestStreak = max over sessions, streaks never join across sessions.
 */
export function playerStats(
  records: readonly GameRecord[],
  profileId: string,
  scope: StatsScope,
  sessions: readonly Session[],
): PlayerStats {
  const existing = new Set(sessions.map((s) => s.id));
  const inScope = records
    .map((r, idx) => ({ r, idx }))
    .filter(({ r }) => {
      if (!counted(r) || r.sessionId === null) return false;
      return scope === 'all' ? existing.has(r.sessionId) : r.sessionId === scope.sessionId;
    })
    .filter(({ r }) => r.players.some((p) => p.profileId === profileId));

  const byFaction = Object.fromEntries(
    FACTIONS.map((f) => [f, { games: 0, wins: 0, winRate: null } satisfies FactionStats]),
  ) as Record<Faction, FactionStats>;
  let points = 0;
  let games = 0;
  let wins = 0;
  let timesEliminatedFirst = 0;
  const roleCounts: PlayerStats['roleCounts'] = { lover: 0, revenger: 0, ghost: 0, duelist: 0 };
  let duelWins = 0;
  let duelLosses = 0;
  let adjustmentPoints = 0;

  const perSession = new Map<string, { r: GameRecord; idx: number; won: boolean }[]>();
  for (const { r, idx } of inScope) {
    const me = r.players.find((p) => p.profileId === profileId);
    if (!me) continue;
    points += me.totalPoints;
    if (me.role) roleCounts[me.role]++;
    for (const adjustment of me.adjustments) {
      adjustmentPoints += adjustment.points;
      if (adjustment.reason === 'duelist_win') duelWins++;
      if (adjustment.reason === 'duelist_loss') duelLosses++;
    }
    games += 1;
    if (me.won) wins += 1;
    const f = byFaction[me.faction];
    f.games += 1;
    if (me.won) f.wins += 1;
    if (r.eliminations.some((e) => e.order === 1 && e.cause === 'vote' && e.profileId === profileId)) {
      timesEliminatedFirst += 1;
    }
    const sid = r.sessionId as string;
    const list = perSession.get(sid) ?? [];
    list.push({ r, idx, won: me.won });
    perSession.set(sid, list);
  }
  for (const f of FACTIONS) byFaction[f].winRate = rate(byFaction[f].wins, byFaction[f].games);

  let longestStreak = 0;
  let currentStreak = 0;
  let latestTime = -Infinity;
  let latestIdx = -1;
  for (const list of perSession.values()) {
    list.sort((a, b) => Date.parse(a.r.finishedAt) - Date.parse(b.r.finishedAt) || a.idx - b.idx);
    let streak = 0;
    for (const g of list) {
      streak = g.won ? streak + 1 : 0;
      if (streak > longestStreak) longestStreak = streak;
    }
    const last = list[list.length - 1];
    if (!last) continue;
    const t = Date.parse(last.r.finishedAt);
    if (t > latestTime || (t === latestTime && last.idx > latestIdx)) {
      latestTime = t;
      latestIdx = last.idx;
      currentStreak = streak;
    }
  }

  return {
    profileId,
    points,
    games,
    wins,
    winRate: rate(wins, games),
    byFaction,
    roleCounts,
    duelWins,
    duelLosses,
    adjustmentPoints,
    timesEliminatedFirst,
    currentStreak,
    longestStreak,
  };
}

export interface SessionSummary {
  sessionId: string;
  name: string;
  startedAt: string;
  endedAt: string | null;
  completedGames: number;
  participants: number;
  /** Everyone tied for first; empty when no games were played. */
  topScorers: { profileId: string; name: string; points: number }[];
}

export function sessionSummary(data: CompetitiveData, sessionId: string): SessionSummary | null {
  const s = data.sessions.find((x) => x.id === sessionId);
  if (!s) return null;
  const games = data.records.filter((r) => r.sessionId === sessionId && counted(r));
  const board = leaderboard(data.records, data.profiles, sessionId);
  return {
    sessionId,
    name: s.name,
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    completedGames: games.length,
    participants: board.length,
    topScorers:
      games.length === 0
        ? []
        : board.filter((r) => r.rank === 1).map((r) => ({ profileId: r.profileId, name: r.name, points: r.points })),
  };
}
