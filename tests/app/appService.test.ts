import { describe, expect, it, vi } from 'vitest';
import { AppService } from '../../src/app/appService';
import { bundledBank } from '../../src/app/bundled';
import { DEFAULT_GAME_SETTINGS, privateRoleInfo, publicView, type SpecialRoleConfig } from '../../src/core/game';
import { seededRng } from '../../src/core/rng';
import { DEFAULT_SCORING, leaderboard, playerStats } from '../../src/sessions';
import { MemoryAdapter } from '../../src/storage/memoryAdapter';
import { DocumentStore } from '../../src/storage/store';
import { createEmptyBank } from '../../src/words/bank';

const clock = () => '2026-12-11T18:00:00.000Z';
async function table(seed = 12, bank = bundledBank) {
  const adapter = new MemoryAdapter();
  const store = new DocumentStore(adapter);
  const app = new AppService(store,seededRng(seed),clock);
  await app.init(bank);
  const ids = await Promise.all(['Priya','Ava','Jules','Dara','Oli'].map(n => app.addProfile(n)));
  const setup = { profileIds: ids, settings: DEFAULT_GAME_SETTINGS, filters: app.getSnapshot().settings.filters, sessionId: null };
  return { app, store, adapter, setup, reopen: () => new AppService(store,seededRng(seed),clock) };
}
async function revealTable(app: AppService) {
  for (const _player of app.getSnapshot().currentGame!.players) {
    await app.gameAction({ type: 'reveal_show' });
    await app.gameAction({ type: 'reveal_hide_next' });
  }
  return app.getSnapshot().currentGame!;
}
async function win(app: AppService) {
  await revealTable(app);
  const spy = app.getSnapshot().currentGame!.players.find(p => p.faction === 'undercover')!;
  await app.gameAction({ type: 'eliminate', profileId: spy.profileId });
}
function board(app: AppService, id: string) {
  const { records, profiles } = app.getSnapshot().competitive;
  return leaderboard(records, profiles, id);
}

describe('the offline table', () => {
  const allRoles: SpecialRoleConfig = { mode: 'all', enabled: ['lovers', 'revenger', 'ghost', 'duelists', 'mrmeme'], randomCount: 5 };
  const smallBank = { ...bundledBank, pairs: bundledBank.pairs.slice(0, 3) };
  it('plays a role session through a ghost, a revenge pick, linked lovers, a guess and a scored duel', async () => {
    const { app, setup, reopen } = await table(31, smallBank);
    const extra = await Promise.all(['Sam', 'Maya', 'Arjun'].map(name => app.addProfile(name)));
    const scoring = { ...DEFAULT_SCORING, duelistWin: 4, duelistLoss: -3 };
    const sessionId = await app.startSession('Role night', scoring);
    await app.startGame({ ...setup, profileIds: [...setup.profileIds, ...extra], sessionId,
      settings: { ...setup.settings, mrWhiteCount: 1, specialRoles: allRoles } });
    await expect(app.updateSessionScoring(sessionId, DEFAULT_SCORING)).rejects.toThrow(/locked/);
    const initial = await revealTable(app);
    const ghost = initial.players.find(p => p.role === 'ghost')!;
    const revenger = initial.players.find(p => p.role === 'revenger')!;
    const lover = initial.players.find(p => p.role === 'lover' && p.faction === 'civilian')!;
    const white = initial.players.find(p => p.faction === 'mrwhite')!;
    const spy = initial.players.find(p => p.faction === 'undercover')!;
    expect(privateRoleInfo(initial, white.profileId)).toMatchObject({ roleName: 'Lover', partnerName: lover.name });
    expect(initial.memePerformerId).toBeTruthy();
    const afterGhost = await app.gameAction({ type: 'eliminate', profileId: ghost.profileId });
    expect(publicView(afterGhost).players.find(p => p.profileId === ghost.profileId)).toMatchObject({ alive: false, ghost: true });
    expect(afterGhost.memePerformerId).not.toBe(initial.memePerformerId);
    await app.gameAction({ type: 'eliminate', profileId: revenger.profileId });
    async function reload() {
      const next = reopen();
      await next.init(smallBank);
      expect(next.getSnapshot().ready).toBe(true);
      return next;
    }
    const pick = await reload();
    expect(pick.getSnapshot().currentGame?.pending[0]).toEqual({ kind: 'revenger_pick', profileId: revenger.profileId });
    expect(pick.getSnapshot().settings.game.specialRoles).toEqual(allRoles);
    await expect(pick.selectRevengeTarget(revenger.profileId, ghost.profileId)).rejects.toThrow(/surviving/);
    await pick.selectRevengeTarget(revenger.profileId, lover.profileId);
    const confirmed = await reload();
    expect(confirmed.getSnapshot().currentGame?.revengeTargetId).toBe(lover.profileId);
    const chain = await confirmed.gameAction({ type: 'revenger_pick', profileId: revenger.profileId, targetId: lover.profileId });
    expect(chain.eliminations.slice(2)).toEqual([
      { order: 3, round: 2, profileId: lover.profileId, cause: 'revenge', triggeredBy: revenger.profileId },
      { order: 4, round: 2, profileId: white.profileId, cause: 'lovers', triggeredBy: lover.profileId },
    ]);
    for (const order of [3, 4]) {
      const notice = await reload();
      expect(notice.getSnapshot().currentGame?.announcementOrder).toBe(order);
      await notice.acknowledgeElimination(chain.gameId, order);
    }
    const guess = await reload();
    expect(guess.getSnapshot().currentGame?.pending[0]).toEqual({ kind: 'mrwhite_guess', profileId: white.profileId });
    await guess.gameAction({ type: 'mrwhite_guess', profileId: white.profileId, correct: false });
    await guess.gameAction({ type: 'eliminate', profileId: spy.profileId });
    const finished = await reload();
    await finished.init(smallBank);
    const { records, sessions } = finished.getSnapshot().competitive;
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ winner: 'civilian', duelOutcome: { winnerId: spy.partnerId, loserId: spy.profileId } });
    expect(playerStats(records, spy.partnerId!, { sessionId }, sessions)).toMatchObject({
      points: 6, duelWins: 1, roleCounts: { duelist: 1 }, adjustmentPoints: 4,
    });
    expect(playerStats(records, spy.profileId, 'all', sessions)).toMatchObject({ points: -3, duelLosses: 1, adjustmentPoints: -3 });
    expect(board(finished, sessionId).find(p => p.profileId === ghost.profileId)?.points).toBe(2);
  });
  it('keeps the classic deal, round starters, vote and scores when roles are switched off', async () => {
    const { app, setup } = await table(12, smallBank);
    const store = new DocumentStore(new MemoryAdapter());
    await store.save('competitive', app.getSnapshot().competitive);
    const off = new AppService(store, seededRng(12), clock);
    await off.init(smallBank);
    await off.startGame({ ...setup, settings: { ...setup.settings, specialRoles: { ...allRoles, mode: 'off' } } });
    await app.startGame(setup);
    const classic = await revealTable(app);
    const disabled = await revealTable(off);
    expect({ ...disabled, settings: classic.settings, gameId: classic.gameId }).toEqual(classic);
    const spy = classic.players.find(p => p.faction === 'undercover')!;
    for (const service of [app, off]) await service.gameAction({ type: 'eliminate', profileId: spy.profileId });
    const record = app.getSnapshot().competitive.records[0]!;
    expect({ ...off.getSnapshot().competitive.records[0], settings: record.settings, gameId: record.gameId }).toEqual(record);
  });
  it('rejects role validation errors and allows a random count that only produces a planning note', async () => {
    const { app, setup } = await table(12, smallBank);
    const settings = { ...setup.settings, specialRoles: allRoles };
    await expect(app.startGame({ ...setup, settings })).rejects.toThrow(/distinct players/);
    const random = { ...allRoles, mode: 'random' as const };
    await expect(app.startGame({ ...setup, settings: { ...settings, specialRoles: random } })).resolves.toMatchObject({ ok: true });
    expect(app.getSnapshot().currentGame?.activeRoles).toHaveLength(4);
  });
  it('finishes a classic game, locks scoring and awards the winning faction session points', async () => {
    const { app, setup, reopen } = await table();
    const id = await app.startSession('Friday night');
    await app.startGame({ ...setup, sessionId: id });
    await expect(app.updateSessionScoring(id,{ civilianWin: 10, undercoverWin: 3, mrWhiteWin: 5 })).rejects.toThrow(/locked/);
    await expect(app.endSession(id)).rejects.toThrow(/current game/);
    await expect(app.startGame(setup)).rejects.toThrow(/current game/);
    await win(app);
    const next = reopen();
    await next.init();
    expect(next.getSnapshot().competitive.records).toHaveLength(1);
    expect(next.getSnapshot().currentGame?.winner).toBe('civilian');
    expect(board(next,id).map(r => r.points)).toEqual([2,2,2,2,0]);
    expect(next.getSnapshot().competitive.lastRoster).toEqual(setup.profileIds);
  });
  it('waits for the history write before the game write and before resolving a reveal', async () => {
    const { app, setup, adapter } = await table();
    await app.startGame(setup);
    const writes: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let reached!: () => void;
    const historyWrite = new Promise<void>(resolve => { reached = resolve; });
    const write = adapter.write.bind(adapter);
    vi.spyOn(adapter,'write').mockImplementation(async (key,value) => {
      writes.push(key);
      if (key === 'history') { reached(); await gate; }
      await write(key,value);
    });
    let done = false;
    const promise = app.gameAction({ type: 'reveal_show' }).then(() => { done = true; });
    await historyWrite;
    expect(done).toBe(false);
    expect(writes).toEqual(['history']);
    expect(app.getSnapshot().currentGame?.phase).toMatchObject({ revealed: false });
    release();
    await promise;
    expect(writes).toEqual(['history','currentGame']);
    expect(JSON.parse((await adapter.read('history'))!).events).toHaveLength(1);
  });
  it('does not consume a pair when the first player is Mr. White', async () => {
    const { app, setup } = await table(1);
    await app.startGame({ ...setup, settings: { ...setup.settings, undercoverCount: 0, mrWhiteCount: 1 } });
    expect(app.getSnapshot().currentGame!.players[0]?.faction).toBe('mrwhite');
    await app.gameAction({ type: 'reveal_show' });
    expect(app.getSnapshot().currentGame?.pairConsumed).toBe(false);
    expect(app.getSnapshot().history.events).toEqual([]);
  });
  it.each([false,true])('records an abandoned game with reveal=%s', async revealed => {
    const { app, setup } = await table();
    await app.startGame(setup);
    if (revealed) await app.gameAction({ type: 'reveal_show' });
    await app.gameAction({ type: 'abandon' });
    expect(app.getSnapshot().history.events.length).toBe(Number(revealed));
    const [record] = app.getSnapshot().competitive.records;
    expect(record?.status).toBe('abandoned');
    expect(record?.players.every(p => p.totalPoints === 0)).toBe(true);
  });
  it('recovers a terminal write without its record and repairs missing history exactly once', async () => {
    const { app, setup, store, reopen } = await table();
    await app.startGame(setup);
    const before = app.getSnapshot();
    await win(app);
    await store.save('competitive',before.competitive);
    await store.save('history',before.history);
    const restarted = reopen();
    await restarted.init();
    await restarted.init();
    expect(restarted.getSnapshot().competitive.records).toHaveLength(1);
    expect(restarted.getSnapshot().history.events).toHaveLength(1);
  });
  it('coalesces rematches and leaves the new game untouched after it starts', async () => {
    const { app, setup } = await table();
    await app.startGame(setup);
    await app.gameAction({ type: 'abandon' });
    const old = app.getSnapshot().currentGame!;
    const a = app.rematch();
    expect(app.rematch()).toBe(a);
    await a;
    const fresh = app.getSnapshot().currentGame!;
    expect(fresh.gameId).not.toBe(old.gameId);
    expect(fresh.pair.pairId).not.toBe(old.pair.pairId);
    await app.rematch();
    expect(app.getSnapshot().currentGame).toBe(fresh);
  });
  it('keeps standalone outcomes and history resets independent of session scores', async () => {
    const { app, setup, reopen } = await table();
    const id = await app.startSession('Friday');
    await app.startGame({ ...setup, sessionId: id });
    await win(app);
    const ranked = board(app,id);
    await app.startGame(setup);
    await win(app);
    expect(board(app,id)).toEqual(ranked);
    await app.resetHistory('all');
    const next = reopen();
    await next.init();
    expect(next.getSnapshot().history.events).toEqual([]);
    expect(board(next,id)).toEqual(ranked);
  });
  it('surfaces every corrupt document and quarantines only the selected one', async () => {
    const { app, adapter } = await table();
    adapter.corrupt('history','truncated');
    adapter.corrupt('settings','{}broken');
    await app.init();
    expect([...app.getSnapshot().corruptKeys].sort()).toEqual(['history','settings']);
    await expect(app.addProfile('Sam')).rejects.toThrow();
    await expect(app.recover('history',false)).rejects.toThrow(/backup/);
    expect(await adapter.read('history')).toBe('truncated');
    await app.recover('history',true);
    expect(app.getSnapshot().corruptKeys).toEqual(['settings']);
    expect((await adapter.keys()).some(k => k.startsWith('history.corrupt-'))).toBe(true);
  });
  it.each(['csv','json'] as const)('imports and round-trips %s without storing a pair twice', async format => {
    const { app } = await table();
    const report = await app.importFile('new.csv','word_a,word_b\nTamarack,Mesquite','csv','Trees');
    expect(report.accepted).toBe(1);
    const size = app.getSnapshot().wordbank.pairs.length;
    const file = app.exportBank(format,[report.libraryId!]);
    const again = await app.importFile(file.fileName,file.text,format);
    expect(again).toMatchObject({ accepted: 0, linked: 1, exactDuplicates: 0 });
    const bank = app.getSnapshot().wordbank;
    expect(bank.pairs).toHaveLength(size);
    expect(bank.libraries.map(l => l.id)).toContain(again.libraryId);
    expect(bank.pairs.find(p => p.wordA === 'Tamarack')?.libraryIds).toEqual([report.libraryId, again.libraryId]);
  });
  it('pools overlapping libraries once at deal time and keeps history per pair', async () => {
    const { app, setup } = await table(5, { ...bundledBank, pairs: bundledBank.pairs.slice(0, 3) });
    const text = 'word_a,word_b\n' + bundledBank.pairs.slice(0, 3).map(p => `"${p.wordA}","${p.wordB}"`).join('\n');
    const report = await app.importFile('overlap.csv', text, 'csv');
    expect(report).toMatchObject({ accepted: 0, linked: 3 });
    const filters = app.getSnapshot().settings.filters;
    expect(filters.libraryIds).toContain(report.libraryId);
    const dealt: string[] = [];
    for (let i = 0; i < 3; i++) {
      const result = await app.startGame({ ...setup, filters });
      if (!result.ok) throw new Error(result.reason);
      dealt.push(result.game.pair.pairId);
      await app.gameAction({ type: 'reveal_show' });
      await app.gameAction({ type: 'abandon' });
    }
    expect(new Set(dealt).size).toBe(3);
    await expect(app.startGame({ ...setup, filters })).resolves.toMatchObject({ ok: false, reason: 'exhausted' });
  });
  it('merges new bundled pairs while preserving ids, played history and imports', async () => {
    const { app, store, setup, reopen } = await table();
    const first = bundledBank.pairs[0]!;
    await store.save('wordbank',{ ...createEmptyBank(), libraries: bundledBank.libraries, pairs: [first] });
    await app.init({ ...bundledBank, pairs: [first] });
    await app.startGame(setup);
    await app.gameAction({ type: 'reveal_show' });
    await app.gameAction({ type: 'abandon' });
    const report = await app.importFile('trees.csv','word_a,word_b\nTamarack,Mesquite','csv');
    const next = reopen();
    await next.init({ ...bundledBank, pairs: bundledBank.pairs.slice(0,2) });
    expect(next.getSnapshot().wordbank.pairs.map(p => p.id)).toContain(first.id);
    expect(next.getSnapshot().wordbank.pairs).toHaveLength(3);
    expect(next.getSnapshot().wordbank.libraries.some(l => l.id === report.libraryId)).toBe(true);
    expect(next.getSnapshot().history.events[0]?.pairId).toBe(first.id);
  });
  it('persists normalized topic switches across reloads and supports turning them back on', async () => {
    const { app, reopen } = await table();
    await app.setTopicEnabled('masjv', 'Food & drinks', false);
    const next = reopen();
    await next.init();
    expect(next.getSnapshot().settings.filters.excludedTopics).toEqual({ masjv: ['food-and-drinks'] });
    await next.setTopicEnabled('masjv', 'food-and-drinks', true);
    expect(next.getSnapshot().settings.filters.excludedTopics).toEqual({});
  });
  it('deals every eligible pair while excluding a topic only in the chosen library', async () => {
    const [first, second] = bundledBank.libraries;
    const pairs = bundledBank.pairs.slice(0, 4).map((pair, i) => ({
      ...pair, libraryIds: [i < 2 ? first!.id : second!.id], category: i === 1 ? 'Music' : 'Places',
    }));
    const { app, setup } = await table(32, { ...bundledBank, pairs });
    await app.setLibraryEnabled(second!.id, true);
    await app.setTopicEnabled(first!.id, 'places', false);
    const filters = app.getSnapshot().settings.filters;
    const dealt = [];
    for (let i = 0; i < pairs.length - 1; i++) {
      const result = await app.startGame({ ...setup, filters });
      if (!result.ok) throw new Error(result.reason);
      dealt.push(result.game.pair.pairId);
      await app.gameAction({ type: 'reveal_show' });
      await app.gameAction({ type: 'abandon' });
    }
    expect(dealt.sort()).toEqual(pairs.slice(1).map(p => p.id).sort());
    await expect(app.startGame({ ...setup, filters })).resolves.toMatchObject({ ok: false, reason: 'exhausted' });
  });
  it('returns actionable selection failures', async () => {
    const { app, setup } = await table();
    await expect(app.startGame({ ...setup, filters: { ...setup.filters, libraryIds: [] } })).resolves.toMatchObject({ ok: false, reason: 'no_libraries' });
    await expect(app.startGame({ ...setup, filters: { ...setup.filters, categories: ['missing'] } })).resolves.toMatchObject({ ok: false, reason: 'empty_pool' });
    const report = await app.importFile('trees.csv','word_a,word_b\nTamarack,Mesquite','csv');
    const input = { ...setup, filters: { ...setup.filters, libraryIds: [report.libraryId!] } };
    await app.startGame(input);
    await app.gameAction({ type: 'reveal_show' });
    await app.gameAction({ type: 'abandon' });
    await expect(app.startGame(input)).resolves.toMatchObject({ ok: false, reason: 'exhausted' });
  });
  it('recovers a deal interrupted between the game write and scoring lock', async () => {
    const { app, adapter, setup, reopen } = await table();
    const id = await app.startSession('Friday');
    const write = adapter.write.bind(adapter);
    vi.spyOn(adapter,'write').mockImplementation(async (key,value) => {
      if (key === 'competitive') throw new Error('Device storage full');
      await write(key,value);
    });
    await expect(app.startGame({ ...setup, sessionId: id })).rejects.toThrow('Device storage full');
    expect(app.getSnapshot().ready).toBe(false);
    vi.restoreAllMocks();
    const next = reopen();
    await next.init();
    const restored = next.getSnapshot();
    expect(restored.currentGame?.startPending).toBe(false);
    expect(restored.competitive.sessions[0]?.scoringLocked).toBe(true);
    expect(restored.competitive.lastRoster).toEqual(setup.profileIds);
    expect(restored.history.events).toHaveLength(0);
  });
  it('keeps the first reveal hidden when its history write fails and supports a retry', async () => {
    const { app, adapter, setup } = await table();
    await app.startGame(setup);
    adapter.failNextWrite();
    await expect(app.gameAction({ type: 'reveal_show' })).rejects.toThrow();
    expect(app.getSnapshot().currentGame?.phase).toMatchObject({ revealed: false });
    await app.init();
    await app.gameAction({ type: 'reveal_show' });
    expect(app.getSnapshot().history.events).toHaveLength(1);
    expect(app.getSnapshot().currentGame?.phase).toMatchObject({ revealed: true });
  });
  it('retains consumed imports after library and session deletion', async () => {
    const { app, setup, reopen } = await table();
    const report = await app.importFile('trees.csv','word_a,word_b\nTamarack,Mesquite','csv');
    const libraryId = report.libraryId!;
    await app.renameLibrary(libraryId,'Tree pairs');
    await app.setLibraryEnabled(libraryId,true);
    const id = await app.startSession('Friday');
    await app.startGame({ ...setup, sessionId: id, filters: { ...setup.filters, libraryIds: [libraryId] } });
    await app.removeImportedLibrary(libraryId);
    await win(app);
    await app.endSession(id);
    await app.deleteSession(id);
    const next = reopen();
    await next.init();
    expect(next.getSnapshot().competitive.records).toHaveLength(0);
    expect(next.getSnapshot().history.events).toHaveLength(1);
    expect(next.getSnapshot().settings.filters.libraryIds).not.toContain(libraryId);
    expect((await next.importFile('trees.csv','word_a,word_b\nTamarack,Mesquite','csv')).accepted).toBe(0);
  });
});

