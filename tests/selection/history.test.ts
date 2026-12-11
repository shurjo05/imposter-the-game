import { describe, expect, it } from 'vitest';
import {
  HISTORY_SCHEMA_VERSION,
  createEmptyHistory,
  deserializeHistory,
  historyStats,
  playedPairIds,
  recordPlayed,
  resetHistory,
  serializeHistory,
} from '../../src/selection/history';
import { allFilters, bankOf, historyWith, mk } from './util';
import { selectPair } from '../../src/selection/select';
import { seededRng } from '../../src/core/rng';

const NOW = '2026-01-01T00:00:00.000Z';

describe('history', () => {
  it('starts empty with the schema version', () => {
    const h = createEmptyHistory();
    expect(h).toMatchObject({ schemaVersion: HISTORY_SCHEMA_VERSION, nextSequence: 0, events: [], resets: [] });
  });

  it('recordPlayed assigns increasing sequences', () => {
    const r1 = recordPlayed(createEmptyHistory(), { gameId: 'a', pair: mk('Cat', 'Dog'), now: NOW });
    const r2 = recordPlayed(r1.history, { gameId: 'b', pair: mk('Sun', 'Moon'), now: new Date(NOW) });
    expect(r1.event.sequence).toBe(0);
    expect(r2.event.sequence).toBe(1);
    expect(r2.history.nextSequence).toBe(2);
    expect(r2.event.playedAt).toBe(NOW);
    expect(r1.event.wordKeys).toContain('cat');
  });

  it('is idempotent per gameId', () => {
    const r1 = recordPlayed(createEmptyHistory(), { gameId: 'a', pair: mk('Cat', 'Dog'), now: NOW });
    const r2 = recordPlayed(r1.history, { gameId: 'a', pair: mk('Cat', 'Dog'), now: NOW });
    expect(r2.alreadyRecorded).toBe(true);
    expect(r2.history).toBe(r1.history);
    expect(r2.history.events).toHaveLength(1);
    expect(r2.history.nextSequence).toBe(1);
  });

  it('alias ids block the current id', () => {
    const old = { ...mk('Cat', 'Dog'), id: 'p_old' };
    const cur = mk('Cat', 'Dog');
    const h = historyWith([old]);
    expect(playedPairIds(h, {}).has(cur.id)).toBe(false);
    expect(playedPairIds(h, { p_old: cur.id }).has(cur.id)).toBe(true);
    const bank = { ...bankOf([cur, mk('Sun', 'Moon')]), idAliases: { p_old: cur.id } };
    for (let s = 1; s <= 20; s++) {
      const r = selectPair({ bank, history: h, filters: allFilters(bank), rng: seededRng(s) });
      expect(r.ok && r.pairId).toBe(mk('Sun', 'Moon').id);
    }
  });

  it('partial reset frees only selected categories and keeps nextSequence', () => {
    const food = [mk('Pizza', 'Burger', 'Food'), mk('Rice', 'Bread', 'Food')];
    const place = [mk('Paris', 'London', 'Places')];
    const h = historyWith([...food, ...place]);
    const r = resetHistory(h, { categories: ['Food'] }, NOW);
    const ids = playedPairIds(r);
    expect(ids.has(place[0]!.id)).toBe(true);
    expect(food.some((p) => ids.has(p.id))).toBe(false);
    expect(r.nextSequence).toBe(3);
    expect(r.resets[0]).toMatchObject({ scope: { categories: ['food'] }, removedEvents: 2 });
    const next = recordPlayed(r, { gameId: 'x', pair: food[0]!, now: NOW });
    expect(next.event.sequence).toBe(3);
  });

  it('full reset clears events but never lowers nextSequence', () => {
    const h = historyWith([mk('Pizza', 'Burger'), mk('Rice', 'Bread')]);
    const r = resetHistory(h, 'all', NOW);
    expect(r.events).toHaveLength(0);
    expect(r.nextSequence).toBe(2);
    expect(r.resets[0]).toMatchObject({ scope: 'all', removedEvents: 2 });
  });

  it('survives a JSON round trip (restart)', () => {
    const h = resetHistory(historyWith([mk('Pizza', 'Burger', 'Food'), mk('Tinder', 'Hinge', 'Apps')]), { categories: ['Food'] }, NOW);
    const back = deserializeHistory(serializeHistory(h));
    expect(back).toEqual(h);
    expect(() => deserializeHistory('{"schemaVersion":99}')).toThrow();
  });

  it('historyStats counts per overall, category and library', () => {
    const pairs = [mk('Pizza', 'Burger', 'Food'), mk('Rice', 'Bread', 'Food'), mk('Paris', 'London', 'Places', 'easy', 'masjv')];
    const bank = bankOf(pairs);
    const stats = historyStats(bank, historyWith([pairs[0]!, pairs[2]!]));
    expect(stats).toMatchObject({ total: 3, played: 2, unplayed: 1 });
    expect(stats.categories.find((c) => c.key === 'food')).toMatchObject({ total: 2, played: 1, unplayed: 1 });
    expect(stats.libraries.find((l) => l.libraryId === 'masjv')).toMatchObject({ total: 1, played: 1 });
  });
});
