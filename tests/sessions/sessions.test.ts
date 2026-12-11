import { describe, expect, it } from 'vitest';
import {
  CompetitiveError,
  addProfile,
  archiveProfile,
  deleteProfile,
  deleteSession,
  displayName,
  emptyCompetitiveData,
  endSession,
  lockScoringOnGameStart,
  renameProfile,
  startSession,
  unarchiveProfile,
  updateSessionScoring,
} from '../../src/sessions';
import { NOW } from '../game/util';
import { dataWith, finalize, playGame } from './util';

describe('profiles', () => {
  it('trims names, rejects empty and case-insensitive duplicates among non-archived', () => {
    let d = addProfile(emptyCompetitiveData(), { id: 'a', name: '  Alice ', now: NOW });
    expect(d.profiles[0]?.name).toBe('Alice');
    expect(() => addProfile(d, { id: 'b', name: '   ', now: NOW })).toThrow(CompetitiveError);
    expect(() => addProfile(d, { id: 'b', name: 'ALICE', now: NOW })).toThrow(CompetitiveError);
    d = archiveProfile(d, 'a');
    d = addProfile(d, { id: 'b', name: 'alice', now: NOW }); // archived names are free
    expect(() => unarchiveProfile(d, 'a')).toThrow(CompetitiveError);
  });

  it('rename keeps record snapshots and displays the latest name', () => {
    let d = finalize(dataWith(['A', 'B', 'C', 'D']), playGame('g1', 'cccu', ['p4']));
    d = renameProfile(d, 'p1', 'Zed');
    expect(displayName(d, 'p1')).toBe('Zed');
    expect(d.records[0]?.players[0]?.name).toBe('Player 1');
    expect(() => renameProfile(d, 'p2', 'zed')).toThrow(CompetitiveError);
    expect(renameProfile(d, 'p1', 'ZED').profiles[0]?.name).toBe('ZED');
  });

  it('never deletes referenced profiles, deletes unreferenced ones', () => {
    let d = finalize(dataWith(['A', 'B', 'C', 'D', 'E']), playGame('g1', 'cccu', ['p4']));
    expect(() => deleteProfile(d, 'p1')).toThrow(CompetitiveError);
    d = addProfile(d, { id: 'x', name: 'Extra', now: NOW });
    expect(deleteProfile(d, 'x').profiles.some((p) => p.id === 'x')).toBe(false);
  });
});

describe('sessions', () => {
  it('starts with a date-based default name and refuses a second active session', () => {
    const d = startSession(emptyCompetitiveData(), { id: 's1', name: '  ', now: '2026-12-11T12:00:00.000Z' });
    expect(d.sessions[0]?.name).toBe('Game night – Dec 11, 2026');
    expect(d.activeSessionId).toBe('s1');
    expect(() => startSession(d, { id: 's2', now: NOW })).toThrow(CompetitiveError);
  });

  it('scoring: integers only, negatives ok, locked after first game', () => {
    let d = dataWith(['A']);
    d = updateSessionScoring(d, 's1', { civilianWin: -1, undercoverWin: 4, mrWhiteWin: 0 });
    expect(d.sessions[0]?.scoring.civilianWin).toBe(-1);
    expect(() => updateSessionScoring(d, 's1', { civilianWin: 1.5, undercoverWin: 1, mrWhiteWin: 1 })).toThrow(CompetitiveError);
    d = lockScoringOnGameStart(d, 's1');
    expect(d.sessions[0]?.scoringLocked).toBe(true);
    expect(() => updateSessionScoring(d, 's1', { civilianWin: 1, undercoverWin: 1, mrWhiteWin: 1 })).toThrow(CompetitiveError);
  });

  it('end refuses with a game in progress, then clears the active session', () => {
    const d = dataWith(['A']);
    expect(() => endSession(d, 's1', NOW, 's1')).toThrow(CompetitiveError);
    const ended = endSession(d, 's1', NOW, null);
    expect(ended.activeSessionId).toBeNull();
    expect(ended.sessions[0]?.endedAt).toBe(NOW);
    expect(startSession(ended, { id: 's2', now: NOW }).activeSessionId).toBe('s2');
  });

  it('only deletes ended sessions and removes their records only', () => {
    let d = finalize(dataWith(['A', 'B', 'C', 'D']), playGame('g1', 'cccu', ['p4']));
    expect(() => deleteSession(d, 's1')).toThrow(CompetitiveError);
    d = endSession(d, 's1', NOW);
    d = startSession(d, { id: 's2', now: NOW });
    d = finalize(d, playGame('g2', 'cccu', ['p4'], { sessionId: 's2' }));
    d = deleteSession(d, 's1');
    expect(d.records.map((r) => r.gameId)).toEqual(['g2']);
    expect(d.sessions.map((s) => s.id)).toEqual(['s2']);
  });
});
