import { expect, it } from 'vitest';
import { AppService } from '../../src/app/appService';
import { seededRng } from '../../src/core/rng';
import { MemoryAdapter } from '../../src/storage/memoryAdapter';
import { DocumentStore } from '../../src/storage/store';
import { act, inDiscussion, NOW } from '../game/util';

it('loads a saved v1 game and resumes its pending guess through the app', async () => {
  const expected = act(inDiscussion('ccccw'), { type: 'eliminate', profileId: 'p5' }).state;
  const { activeRoles: _roles, revengerUsed: _used, memePerformerId: _performer, memePerformers: _history, ...v1 } = expected;
  const store = new DocumentStore(new MemoryAdapter());
  await store.save('currentGame', { ...v1, schemaVersion: 1, conceptTags: ['pet'] });
  const reopen = () => new AppService(store, seededRng(1), () => NOW);
  const app = reopen();
  await app.init();
  expect(app.getSnapshot().currentGame).toEqual({ ...expected, conceptTags: ['pet'] });
  await app.gameAction({ type: 'mrwhite_guess', profileId: 'p5', correct: true });
  const again = reopen();
  await again.init();
  expect(again.getSnapshot().currentGame).toMatchObject({ schemaVersion: 2, winner: 'mrwhite', pending: [] });
  expect(again.getSnapshot().competitive.records).toHaveLength(1);
});

it('retains roles, pending interactions and scoring adjustments across v2 reloads', async () => {
  const s = inDiscussion('ccccu', { specialRoles: { mode: 'all', enabled: ['duelists', 'revenger', 'mrmeme'], randomCount: 3 } });
  const revenger = s.players.find(p => p.role === 'revenger')!;
  const target = s.players.find(p => p.role === 'duelist')!;
  const pending = act(s, { type: 'eliminate', profileId: revenger.profileId }).state;
  const store = new DocumentStore(new MemoryAdapter());
  await store.save('currentGame', pending);
  const reopen = () => new AppService(store, seededRng(5), () => NOW);
  const app = reopen();
  await app.init();
  expect(app.getSnapshot().currentGame).toEqual(pending);
  let game = await app.gameAction({ type: 'revenger_pick', profileId: revenger.profileId, targetId: target.profileId });
  await app.acknowledgeElimination(game.gameId, game.announcementOrder!);
  game = app.getSnapshot().currentGame!;
  if (!game.winner) {
    const spy = game.players.find(p => p.faction === 'undercover')!;
    game = await app.gameAction({ type: 'eliminate', profileId: spy.profileId });
  }
  const again = reopen();
  await again.init();
  expect(again.getSnapshot().currentGame).toEqual(game);
  const [record] = again.getSnapshot().competitive.records;
  expect(record).toMatchObject({ activeRoles: s.activeRoles, duelOutcome: { loserId: target.profileId }, memePerformers: game.memePerformers });
  expect(record?.players.find(p => p.profileId === target.profileId)).toMatchObject({
    role: 'duelist', partnerId: target.partnerId, adjustments: [{ reason: 'duelist_loss', points: -2 }],
  });
});
