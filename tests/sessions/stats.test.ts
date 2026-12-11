import { describe, expect, it } from 'vitest';
import { deleteSession, endSession, leaderboard, playerStats, sessionSummary } from '../../src/sessions';
import { archiveProfile, renameProfile, startSession } from '../../src/sessions';
import type { CompetitiveData } from '../../src/sessions';
import { dataWith, finalize, playGame, abandoned } from './util';

const t = (min: number) => `2026-12-11T${String(12 + Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00.000Z`;

/** p1..p4 = c c c u. 'civ' = civilians win (vote p4); 'uc' = undercover wins (vote p1,p2). */
function game(d: CompetitiveData, id: string, kind: 'civ' | 'uc', sessionId: string | null, at: number, letters = 'cccu') {
  const votes = kind === 'civ' ? ['p4'] : ['p1', 'p2'];
  return finalize(d, playGame(id, letters, votes, { sessionId, finishedAt: t(at) }), t(at));
}

describe('leaderboard', () => {
  it('ranks by points with ties sharing a rank (1,1,3) and stable secondary order', () => {
    let d = dataWith(['Dan', 'Cy', 'Bo', 'Al']);
    d = game(d, 'g1', 'civ', 's1', 1); // p1,p2,p3 +2; p4 0
    const rows = leaderboard(d.records, d.profiles, 's1');
    expect(rows.map((r) => [r.name, r.rank, r.points])).toEqual([
      ['Bo', 1, 2],
      ['Cy', 1, 2],
      ['Dan', 1, 2],
      ['Al', 4, 0],
    ]);
    d = game(d, 'g2', 'uc', 's1', 2); // p4 +3 (undercover wins)
    const rows2 = leaderboard(d.records, d.profiles, 's1');
    expect(rows2.map((r) => r.rank)).toEqual([1, 2, 2, 2]);
    expect(rows2[0]?.name).toBe('Al');
  });

  it('handles negative totals, win rate and null win rate', () => {
    const d = finalize(dataWith(['A', 'B', 'C', 'D'], 's1', { civilianWin: -2, undercoverWin: 3, mrWhiteWin: 5 }), playGame('g1', 'cccu', ['p4']));
    const rows = leaderboard(d.records, d.profiles, 's1');
    expect(rows.find((r) => r.name === 'A')?.points).toBe(-2);
    expect(rows.find((r) => r.name === 'A')?.winRate).toBe(1);
    expect(rows.find((r) => r.name === 'D')?.winRate).toBe(0);
    expect(leaderboard([], d.profiles, 's1')).toEqual([]);
  });

  it('excludes standalone and abandoned games', () => {
    let d = dataWith(['A', 'B', 'C', 'D']);
    d = game(d, 'g1', 'civ', null, 1);
    d = finalize(d, abandoned('g2', 'cccu'));
    expect(leaderboard(d.records, d.profiles, 's1')).toEqual([]);
  });

  it('keeps archived players and uses the latest name after rename', () => {
    let d = dataWith(['A', 'B', 'C', 'D']);
    d = game(d, 'g1', 'civ', 's1', 1);
    d = archiveProfile(d, 'p1');
    d = renameProfile(d, 'p2', 'Bee');
    const rows = leaderboard(d.records, d.profiles, 's1');
    expect(rows.map((r) => r.name)).toContain('A');
    expect(rows.map((r) => r.name)).toContain('Bee');
    expect(d.records[0]?.players.find((p) => p.profileId === 'p2')?.name).toBe('Player 2');
    expect(rows).toHaveLength(4);
  });
});

describe('playerStats', () => {
  it('counts draws as games, tracks factions and first eliminations', () => {
    let d = dataWith(['A', 'B', 'C', 'D']);
    d = game(d, 'g1', 'civ', 's1', 1); // p4 (undercover) voted out first
    d = game(d, 'g2', 'uc', 's1', 2); // p1 voted out first
    const draw = { ...playGame('g3', 'cccu', ['p4'], { finishedAt: t(3) }), winner: 'draw' as const };
    d = finalize(d, draw, t(3));
    const p4 = playerStats(d.records, 'p4', { sessionId: 's1' }, d.sessions);
    expect(p4).toMatchObject({ games: 3, wins: 1, points: 3, timesEliminatedFirst: 2 });
    expect(p4.byFaction.undercover).toEqual({ games: 3, wins: 1, winRate: 1 / 3 });
    expect(p4.byFaction.civilian).toEqual({ games: 0, wins: 0, winRate: null });
    const p1 = playerStats(d.records, 'p1', { sessionId: 's1' }, d.sessions);
    expect(p1).toMatchObject({ games: 3, wins: 1, timesEliminatedFirst: 1 });
  });

  it('chain eliminations are never "first"', () => {
    let d = dataWith(['A', 'B', 'C', 'D']);
    d = game(d, 'g1', 'civ', 's1', 1);
    const rec = d.records[0];
    if (!rec) throw new Error('no record');
    const chained = { ...d, records: [{ ...rec, eliminations: rec.eliminations.map((e) => ({ ...e, cause: 'chain' as const })) }] };
    expect(playerStats(chained.records, 'p4', { sessionId: 's1' }, d.sessions).timesEliminatedFirst).toBe(0);
  });

  it('excludes abandoned and standalone games from "all"', () => {
    let d = dataWith(['A', 'B', 'C', 'D']);
    d = game(d, 'g1', 'civ', 's1', 1);
    d = game(d, 'g2', 'civ', null, 2);
    d = finalize(d, abandoned('g3', 'cccu'));
    expect(playerStats(d.records, 'p1', 'all', d.sessions).games).toBe(1);
  });

  it('streaks skip sit-outs and never join across sessions', () => {
    // p1 plays in a civ-win, sits out one (5-player roster p1 absent: letters map to p2..), then wins again.
    let d = dataWith(['A', 'B', 'C', 'D', 'E']);
    d = game(d, 'g1', 'civ', 's1', 1); // p1 W
    // sit-out game: rig a record without p1 by relabeling players
    const out = playGame('g2', 'cccu', ['p4'], { finishedAt: t(2) });
    const outRelabeled = { ...out, players: out.players.map((p, i) => ({ ...p, profileId: `p${i + 2}` })), eliminations: out.eliminations.map((e) => ({ ...e, profileId: `p${Number(e.profileId.slice(1)) + 1}` })) };
    d = finalize(d, outRelabeled, t(2));
    d = game(d, 'g3', 'civ', 's1', 3); // p1 W
    expect(playerStats(d.records, 'p1', { sessionId: 's1' }, d.sessions)).toMatchObject({ games: 2, currentStreak: 2, longestStreak: 2 });
    // second session: p1 loses -> current streak resets; longest stays 2 and doesn't join sessions
    d = endSession(d, 's1', t(10));
    d = startSession(d, { id: 's2', now: t(20) });
    d = game(d, 'g4', 'uc', 's2', 21); // p1 loses (voted out, undercover wins)
    d = game(d, 'g5', 'civ', 's2', 22); // p1 wins
    const all = playerStats(d.records, 'p1', 'all', d.sessions);
    expect(all.longestStreak).toBe(2);
    expect(all.currentStreak).toBe(1);
    expect(playerStats(d.records, 'p1', { sessionId: 's1' }, d.sessions).currentStreak).toBe(2);
  });

  it('currentStreak uses the latest session the player took part in', () => {
    let d = dataWith(['A', 'B', 'C', 'D']);
    d = game(d, 'g1', 'civ', 's1', 1);
    d = game(d, 'g2', 'civ', 's1', 2);
    d = endSession(d, 's1', t(5));
    d = startSession(d, { id: 's2', now: t(6) });
    // player p1 sits out all of s2 (nobody relabelled: other roster); s2 has no p1 games
    const out = playGame('g3', 'cccu', ['p4'], { sessionId: 's2', finishedAt: t(7) });
    const relabeled = { ...out, players: out.players.map((p, i) => ({ ...p, profileId: `p${i + 2}` })), eliminations: out.eliminations.map((e) => ({ ...e, profileId: `p${Number(e.profileId.slice(1)) + 1}` })) };
    d = finalize({ ...dataWith(['A', 'B', 'C', 'D', 'E'], null), ...d, profiles: dataWith(['A', 'B', 'C', 'D', 'E'], null).profiles }, relabeled, t(7));
    expect(playerStats(d.records, 'p1', 'all', d.sessions).currentStreak).toBe(2);
  });
});

describe('sessionSummary', () => {
  it('reports top scorers (ties) and is empty without games', () => {
    let d = dataWith(['A', 'B', 'C', 'D']);
    expect(sessionSummary(d, 's1')?.topScorers).toEqual([]);
    d = game(d, 'g1', 'civ', 's1', 1);
    const sum = sessionSummary(d, 's1');
    expect(sum).toMatchObject({ completedGames: 1, participants: 4, name: expect.stringContaining('Game night') });
    expect(sum?.topScorers.map((x) => x.name)).toEqual(['A', 'B', 'C']);
    expect(sessionSummary(d, 'nope')).toBeNull();
  });

  it('deleting a session removes its stats', () => {
    let d = dataWith(['A', 'B', 'C', 'D']);
    d = game(d, 'g1', 'civ', 's1', 1);
    d = endSession(d, 's1', t(5));
    d = deleteSession(d, 's1');
    expect(d.records).toHaveLength(0);
    expect(playerStats(d.records, 'p1', 'all', d.sessions).games).toBe(0);
  });
});
