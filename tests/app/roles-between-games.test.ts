import { expect, it } from 'vitest';
import { AppService } from '../../src/app/appService';
import { bundledBank } from '../../src/app/bundled';
import { DEFAULT_GAME_SETTINGS } from '../../src/core/game';
import { seededRng } from '../../src/core/rng';
import { MemoryAdapter } from '../../src/storage/memoryAdapter';
import { DocumentStore } from '../../src/storage/store';

const clock = () => '2026-12-11T18:00:00.000Z';

it('applies special roles changed between games to the next game, not the one in progress', async () => {
  const app = new AppService(new DocumentStore(new MemoryAdapter()), seededRng(3), clock);
  await app.init(bundledBank);
  const ids = await Promise.all(['A', 'B', 'C', 'D', 'E', 'F'].map(n => app.addProfile(n)));
  await app.startGame({ profileIds: ids, settings: DEFAULT_GAME_SETTINGS, filters: app.getSnapshot().settings.filters, sessionId: null });
  expect(app.getSnapshot().currentGame!.activeRoles).toEqual([]);

  // Changed while the first game is still running.
  await app.updateSettings({ game: { ...app.getSnapshot().settings.game, specialRoles: { mode: 'all', enabled: ['ghost', 'mrmeme'], randomCount: 1 } } });
  expect(app.getSnapshot().currentGame!.activeRoles).toEqual([]);

  await app.gameAction({ type: 'abandon' });
  await app.rematch();
  expect([...app.getSnapshot().currentGame!.activeRoles].sort()).toEqual(['ghost', 'mrmeme']);
});
