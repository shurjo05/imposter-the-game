import { describe, expect, it } from 'vitest';
import { planRoles, privateRoleInfo, publicView, validateRoles, type RoleType, type SpecialRoleConfig } from '../../src/core/game';
import { seededRng } from '../../src/core/rng';
import { act, newGame, rig, toDiscussion } from './util';

const all: RoleType[] = ['lovers', 'duelists', 'revenger', 'ghost', 'mrmeme'];
const slots = { lovers: 2, duelists: 2, revenger: 1, ghost: 1, mrmeme: 0 };
const config = (mode: SpecialRoleConfig['mode'], randomCount = 5): SpecialRoleConfig => ({ mode, enabled: all, randomCount });

describe('role planning and dealing', () => {
  it('handles disabled roles, minimums, duplicate types, and slot reductions', () => {
    const rng = seededRng(1);
    expect(planRoles(3, undefined, rng)).toEqual({ roles: [], notes: [] });
    expect(planRoles(3, config('off'), rng)).toEqual({ roles: [], notes: [] });
    expect(validateRoles(3, config('off'))).toEqual([]);
    expect(validateRoles(6, config('all'))).toEqual([]);
    expect(validateRoles(3, config('all')).join(' ')).toMatch(/Lovers need at least 5/);
    expect(validateRoles(5, config('all')).join(' ')).toMatch(/distinct players/);
    expect(validateRoles(5, config('random', -1))).toHaveLength(1);
    expect(() => planRoles(5, config('random', 1.5), rng)).toThrow();
    expect(planRoles(3, config('all'), rng).roles).toEqual(['ghost', 'mrmeme']);
    expect(planRoles(3, config('all'), rng).notes).toHaveLength(3);
    expect(planRoles(5, config('all'), rng)).toEqual({
      roles: ['lovers', 'revenger', 'ghost', 'mrmeme'], notes: [expect.stringMatching(/duelists/i)],
    });
    expect(planRoles(5, { ...config('all'), enabled: ['lovers', 'lovers'] }, rng).roles).toEqual(['lovers']);
    expect(planRoles(5, config('random', 10), rng).notes.join(' ')).toMatch(/only 4/);
  });

  it('samples each feasible four-type subset at five players with equal probability', () => {
    const missing = [];
    for (let i = 0; i < 40; i++) {
      const { roles } = planRoles(5, config('random', 4), { next: () => (i + 0.5) / 40 });
      expect(roles).toHaveLength(4);
      missing.push(all.find(role => !roles.includes(role)));
    }
    for (const role of ['lovers', 'duelists', 'revenger', 'ghost']) {
      expect(missing.filter(r => r === role)).toHaveLength(10);
    }
  });

  it('keeps classic seeded deals and round starters identical when roles are explicitly off', () => {
    const classic = toDiscussion(newGame(6, {}, 123));
    const off = { ...config('off'), enabled: [...all] };
    const disabled = toDiscussion(newGame(6, { specialRoles: off }, 123));
    off.enabled.length = 0;
    expect(disabled.settings.specialRoles?.enabled).toEqual(all);
    expect({ ...disabled, settings: classic.settings }).toEqual(classic);
  });

  it('always returns a feasible subset of the requested size across 2,000 seeds and table sizes 3–20', () => {
    for (let seed = 0; seed < 2000; seed++) {
      const rng = seededRng(seed);
      const enabled = all.filter(() => rng.next() < 0.75);
      const randomCount = seed % 7;
      for (let n = 3; n <= 20; n++) {
        const { roles } = planRoles(n, { mode: 'random', enabled, randomCount }, rng);
        const eligible = enabled.filter(r => n >= 5 || r === 'ghost' || r === 'mrmeme');
        const costs = eligible.map(r => slots[r]).sort((a, b) => a - b);
        let remaining = n;
        let capacity = 0;
        for (const cost of costs) {
          if (cost > remaining) break;
          remaining -= cost;
          capacity++;
        }
        if (roles.length !== Math.min(randomCount, capacity) || new Set(roles).size !== roles.length ||
            roles.some(r => !eligible.includes(r)) || roles.reduce((s, r) => s + slots[r], 0) > n) {
          throw new Error(`Infeasible plan at seed ${seed}, table size ${n}`);
        }
      }
    }
  });

  it('deals distinct seats independently of factions and reveals only private role details', () => {
    const loverFactions = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const s = newGame(7, { undercoverCount: 1, mrWhiteCount: 1, specialRoles: config('all') }, seed);
      expect(s.players.filter(p => p.role)).toHaveLength(6);
      expect(s.activeRoles).toEqual(all);
      for (const p of s.players) {
        const info = privateRoleInfo(s, p.profileId);
        if (!p.role) { expect(info).toBeNull(); continue; }
        expect(info?.roleName.toLowerCase()).toBe(p.role);
        expect(info?.description.startsWith(info.roleName + '.')).toBe(true);
        expect(info).not.toHaveProperty('word');
        expect(info).not.toHaveProperty('faction');
        if (p.role === 'lover') loverFactions.add(p.faction);
        if (p.role === 'lover' || p.role === 'duelist') {
          const partner = s.players.find(other => other.profileId === p.partnerId);
          expect(partner).toMatchObject({ role: p.role, partnerId: p.profileId });
          expect(partner?.profileId).not.toBe(p.profileId);
          expect(info?.partnerName).toBe(partner?.name);
          expect(info?.description).toContain(partner?.name);
        }
      }
    }
    expect(loverFactions).toEqual(new Set(['civilian', 'undercover', 'mrwhite']));
  });
});

it('picks a public, living mime performer on every discussion entry and avoids repeats', () => {
  const base = newGame(6, { specialRoles: { ...config('all'), enabled: ['mrmeme'] } });
  expect(base.memePerformers).toEqual([]);
  let s = toDiscussion(rig(base, ['civilian', 'civilian', 'civilian', 'civilian', 'civilian', 'mrwhite']));
  for (let round = 1; round <= 5; round++) {
    const performer = s.players.find(p => p.profileId === s.memePerformerId);
    expect(performer?.eliminatedAtOrder).toBeNull();
    expect(publicView(s).memePerformerId).toBe(performer?.profileId);
    expect(s.memePerformers).toHaveLength(round);
    expect(s.memePerformers.at(-1)).toBe(s.memePerformerId);
    expect(s.memePerformers.at(-2)).not.toBe(s.memePerformerId);
    s = act(s, { type: 'eliminate', profileId: 'p' + round }).state;
  }
});
