import { describe, expect, it, vi } from 'vitest';
import { AppService } from '../../src/app/appService';
import { bundledBank } from '../../src/app/bundled';
import { DEFAULT_GAME_SETTINGS } from '../../src/core/game';
import { seededRng } from '../../src/core/rng';
import { leaderboard } from '../../src/sessions';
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
async function win(app: AppService) {
  for (const _player of app.getSnapshot().currentGame!.players) {
    await app.gameAction({ type: 'reveal_show' });
    await app.gameAction({ type: 'reveal_hide_next' });
  }
  const spy = app.getSnapshot().currentGame!.players.find(p => p.faction === 'undercover')!;
  await app.gameAction({ type: 'eliminate', profileId: spy.profileId });
}
function board(app: AppService, id: string) {
  const { records, profiles } = app.getSnapshot().competitive;
  return leaderboard(records, profiles, id);
}

describe('the offline table', () => {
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
  it.each(['csv','json'] as const)('imports and round-trips %s without adding duplicates', async format => {
    const { app } = await table();
    const report = await app.importFile('new.csv','word_a,word_b\nTamarack,Mesquite','csv','Trees');
    expect(report.accepted).toBe(1);
    const file = app.exportBank(format,[report.libraryId!]);
    const again = await app.importFile(file.fileName,file.text,format);
    expect(again).toMatchObject({ accepted: 0, exactDuplicates: 1 });
    expect(again.skipped[0]?.words).toEqual(['Tamarack','Mesquite']);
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
      ...pair, libraryId: i < 2 ? first!.id : second!.id, category: i === 1 ? 'Music' : 'Places',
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

