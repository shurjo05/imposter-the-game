import { planRoles, roleMinimum, validateRoles, type SpecialRoleConfig } from '../core/game';
import { seededRng } from '../core/rng';
import { useApp } from './context';
import { Stepper, Toggle } from './pieces';
import { roleRules } from './specialRoles';

/** Roles start switched off; no roles switched on means a classic game. A legacy 'off' mode reads as nothing switched on. */
export function currentRoles(config: SpecialRoleConfig | undefined): SpecialRoleConfig {
  if (!config || config.mode === 'off') return { mode: 'all', enabled: [], randomCount: config?.randomCount || 1 };
  return config;
}

export function rolesSummary(config: SpecialRoleConfig | undefined): string {
  const roles = currentRoles(config);
  if (roles.enabled.length === 0) return 'None';
  if (roles.mode === 'random') return 'Random ' + Math.min(roles.randomCount, roles.enabled.length) + ' of ' + roles.enabled.length;
  return roles.enabled.length + ' on';
}

/** Edits the special roles used by the next game dealt. */
export function SpecialRolesEditor({ playerCount, note }: { playerCount: number; note?: string }) {
  const { state, service, run, busy } = useApp();
  const settings = state.settings;
  const roles = currentRoles(settings.game.specialRoles);
  const save = (next: SpecialRoleConfig) => run(() => service.updateSettings({ game: { ...settings.game, specialRoles: next } }));
  const toggle = (type: SpecialRoleConfig['enabled'][number], on: boolean) => {
    const enabled = on ? [...roles.enabled.filter(r => r !== type), type] : roles.enabled.filter(r => r !== type);
    save({ ...roles, enabled, mode: enabled.length < 2 ? 'all' : roles.mode });
  };
  const errors = validateRoles(playerCount, roles);
  // The preview uses its own RNG so opening this never changes the deal.
  const notes = [...new Set([...errors, ...(roles.enabled.length ? planRoles(playerCount, roles, seededRng(0)).notes : [])])];
  return <fieldset disabled={busy}><legend className="sr-only">Special roles</legend>
    {note && <p className="hint">{note}</p>}
    {roleRules.map(role => {
      const tooFew = roleMinimum(role.type) > playerCount;
      const on = roles.enabled.includes(role.type);
      return <Toggle key={role.type} label={role.name} value={on} disabled={tooFew && !on}
        hint={tooFew ? 'Needs at least ' + roleMinimum(role.type) + ' players. ' + role.rule : role.rule}
        onChange={v => toggle(role.type, v)} />;
    })}
    {roles.enabled.length >= 2 && <>
      <Toggle label="Surprise me" value={roles.mode === 'random'}
        hint="Each game uses only some of the roles above, picked at random, so nobody knows which are in play."
        onChange={v => save({ ...roles, mode: v ? 'random' : 'all', randomCount: Math.min(Math.max(roles.randomCount, 1), roles.enabled.length) })} />
      {roles.mode === 'random' && <Stepper label="Roles per game" name="roles per game" value={Math.min(roles.randomCount, roles.enabled.length)}
        max={roles.enabled.length} change={randomCount => save({ ...roles, randomCount: Math.max(1, randomCount) })} />}
    </>}
    {notes.length > 0 && <div className="notice" aria-live="polite">{notes.map(n => <p key={n}>{n}</p>)}</div>}
  </fieldset>;
}
