import { useState } from 'react';
import { validateRoles, validateSetup } from '../core/game';
import { ADULT_CATEGORY_KEY } from '../selection';
import { DIFFICULTIES } from '../words/types';
import { useApp, type Failure } from './context';
import { LibraryTopics } from './LibraryTopics';
import { GameOptions, joinNames, NameForm, Primary, Provenance, Screen, Toggle, toggleItem } from './pieces';
import { currentRoles, rolesSummary, SpecialRolesEditor } from './SpecialRolesEditor';


const messages: Record<Failure,string> = {
  no_libraries: 'Turn on a word library to deal a pair.',
  empty_pool: 'No pairs match these filters. Choose more categories, difficulties or libraries.',
  exhausted: 'Every matching pair has been played. Widen your filters, import pairs or reset word history.',
};
export function Setup({ failure, sessionId }: { failure?: Failure; sessionId?: string | null }) {
  const { state, service, go, run } = useApp();
  const { competitive, settings } = state;
  const active = competitive.sessions.find(s => s.id === competitive.activeSessionId);
  const profiles = competitive.profiles.filter(p => !p.archived);
  const [ids, setIds] = useState(competitive.lastRoster.filter(id => profiles.some(p => p.id === id)));
  const [options, setGame] = useState(settings.game);
  const game = { ...options, specialRoles: settings.game.specialRoles };
  const roles = currentRoles(game.specialRoles);
  const roleErrors = validateRoles(ids.length, roles);
  const [draft, setFilters] = useState(settings.filters);
  const filters = { ...draft, excludedTopics: settings.filters.excludedTopics };
  const [session, setSession] = useState(sessionId === undefined ? active?.id ?? null : sessionId);
  const [reason, setReason] = useState(failure);
  const stats = service.stats();
  const errors = validateSetup(ids.length, game);
  function start() {
    run(async () => {
      const result = await service.startGame({ profileIds: ids, sessionId: session, settings: game, filters });
      if (result.ok) go({ page: 'game' });
      else setReason(result.reason);
    });
  }
  return <Screen title="Game setup" context="Choose who’s playing, then deal the words." actions={<>
    {reason && <div className="notice" role="alert">{messages[reason]} <button onClick={() => go({ page: 'bank' })}>Open word bank</button></div>}
    <Primary disabled={!!errors.length || !!roleErrors.length || !filters.libraryIds.length} onClick={start}>Start a game</Primary></>}>
    <section><h2>Players <span className="count">{ids.length} selected</span></h2>
    {!profiles.length && <p>No players yet. Add the people at the table to get started.</p>}
    <div className="chips">{profiles.map(p => <button key={p.id} aria-pressed={ids.includes(p.id)} onClick={() => setIds(toggleItem(ids,p.id))}>{p.name}</button>)}</div>
    <NameForm label="New player" button="Add" save={async name => { const id = await service.addProfile(name); setIds(old => [...old, id]); }} /></section>
    {active && <section><label>Game context<select value={session ?? ''} onChange={e => setSession(e.target.value || null)}>
      <option value={active.id}>Session: {active.name}</option><option value="">Standalone (not scored)</option></select></label></section>}
    <section><h2>Game settings</h2><GameOptions value={game} change={setGame} />
    {errors.length > 0 && <p className="notice" aria-live="polite">{errors.join(' ')}</p>}</section>
    <details><summary>Special roles <small>{rolesSummary(game.specialRoles)}</small></summary>
      <SpecialRolesEditor playerCount={ids.length} /></details>
    <section><h2>Word libraries</h2>{state.wordbank.libraries.map(l => {
      const counts = stats.libraries.find(c => c.libraryId === l.id)!;
      return <div key={l.id}><Toggle label={<>{l.name}<Provenance value={l.provenance} /></>} hint={counts.unplayed + ' unplayed of ' + counts.total}
        value={filters.libraryIds.includes(l.id)} onChange={() => setFilters({ ...filters, libraryIds: toggleItem(filters.libraryIds,l.id) })} />
        <LibraryTopics counts={counts} /></div>;
    })}{!filters.libraryIds.length && <p className="notice">{messages.no_libraries}</p>}</section>
    <details><summary>Categories <small>{filters.categories.length || 'All'}</small></summary>
      <div className="chips"><button aria-pressed={!filters.categories.length} onClick={() => setFilters({ ...filters, categories: [] })}>All categories</button>
      {stats.categories.filter(c => c.key !== ADULT_CATEGORY_KEY || filters.includeAdult).map(c => {
        const available = stats.libraries.filter(l => filters.libraryIds.includes(l.libraryId) && !filters.excludedTopics?.[l.libraryId]?.includes(c.key)).reduce((n,l) => n + (l.categories.find(cat => cat.key === c.key)?.unplayed ?? 0),0);
        return <button key={c.key} aria-pressed={filters.categories.includes(c.key)} onClick={() => setFilters({ ...filters, categories: toggleItem(filters.categories,c.key) })}>{c.label} ({available})</button>;
      })}</div></details>
    <Toggle label="Include adult humor" value={filters.includeAdult} onChange={includeAdult => setFilters({ ...filters, includeAdult,
      categories: includeAdult ? filters.categories : filters.categories.filter(c => c !== ADULT_CATEGORY_KEY) })} />
    <details><summary>Difficulty <small>{filters.difficulties.length === 4 ? 'All' : joinNames(filters.difficulties) || 'All'}</small></summary>
      <div className="chips">{DIFFICULTIES.map(d => <button key={d} aria-pressed={filters.difficulties.includes(d)} onClick={() => {
        const difficulties = toggleItem(filters.difficulties,d);
        setFilters({ ...filters, difficulties: difficulties.length ? difficulties : [...DIFFICULTIES] });
      }}>{d[0]?.toUpperCase()}{d.slice(1)}</button>)}</div></details>
  </Screen>;
}
