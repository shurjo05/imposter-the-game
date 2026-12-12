import { useState } from 'react';
import { inProgress } from '../app/appService';
import { DEFAULT_SCORING, defaultSessionName, leaderboard, playerStats, sessionSummary, withScoringDefaults, type ScoringConfig } from '../sessions';
import { useApp } from './context';
import { rolesSummary, SpecialRolesEditor } from './SpecialRolesEditor';
import { outcome } from './Game';
import { Confirm, countLabel, date, Icon, joinNames, NameForm, percent, Primary, Role, Screen } from './pieces';
import { roleNames, signedPoints } from './specialRoles';

const factions = ['civilian', 'undercover', 'mrwhite'] as const;
const scoringFields = [
  ['civilianWin', <Role faction="civilian">Civilian win</Role>],
  ['undercoverWin', <Role faction="undercover">Undercover win</Role>],
  ['mrWhiteWin', <Role faction="mrwhite">Mr. White win</Role>],
  ['duelistWin', 'Duelist win'], ['duelistLoss', 'Duelist loss'],
] as const;
function Scoring({ value, change }: { value: ScoringConfig; change?: (v: ScoringConfig) => void }) {
  const points = withScoringDefaults(value);
  return <fieldset><legend>Points</legend>{scoringFields.map(([key, label]) => change ?
    <label className="row" key={key}>{label}<input className="number" type="number" step="1"
      value={Number.isNaN(points[key]) ? '' : points[key]} onChange={e => change({ ...points, [key]: e.target.valueAsNumber })} /></label> :
    <div className="row" key={key}>{label}<span>{signedPoints(points[key])}</span></div>)}</fieldset>;
}
export function NewSession() {
  const { service, run, go } = useApp();
  const [name, setName] = useState(defaultSessionName(new Date().toISOString()));
  const [scoring, change] = useState(DEFAULT_SCORING);
  return <Screen title="Start a session" context="Keep score across the games you play together." actions={
    <Primary disabled={!Object.values(scoring).every(Number.isInteger)} onClick={() => run(async () => {
      const id = await service.startSession(name,scoring); go({ page: 'session', id });
    })}>Start session</Primary>}>
    <label>Session name<input value={name} onChange={e => setName(e.target.value)} /></label>
    <section><Scoring value={scoring} change={change} /><small>Scoring locks when the first game starts.</small></section></Screen>;
}
export function PastSessions() {
  const { state, go } = useApp();
  const past = state.competitive.sessions.filter(s => s.endedAt).reverse();
  return <Screen title="Past sessions" context={past.length ? 'Choose a session to see its final scores.' : 'Your finished sessions will appear here.'}
    actions={!past.length && <Primary onClick={() => state.competitive.activeSessionId ? go({ page: 'session', id: state.competitive.activeSessionId }) : go({ page: 'newSession' })}>
      {state.competitive.activeSessionId ? 'Continue session' : 'Start session'}</Primary>}>
    {past.map(s => {
      const sum = sessionSummary(state.competitive,s.id)!;
      return <button className="row link" key={s.id} onClick={() => go({ page: 'session', id: s.id })}><span><strong>{s.name}</strong>
        <small>{date(s.startedAt)} – {date(s.endedAt!)}</small><small>{countLabel(sum.completedGames, 'game')}, {countLabel(sum.participants, 'player')}</small>
        {!!sum.topScorers.length && <small>Top score: {joinNames(sum.topScorers.map(p => p.name))}</small>}</span><Icon name="next" /></button>;
    })}</Screen>;
}
export function SessionDetail({ id }: { id: string }) {
  const { state, service, go, run, home, notify } = useApp();
  const data = state.competitive;
  const session = data.sessions.find(s => s.id === id);
  const [scoring, change] = useState(session?.scoring ?? DEFAULT_SCORING);
  if (!session) return <Screen title="Session unavailable" actions={<Primary onClick={home}>Home</Primary>} />;
  const archived = !!session.endedAt;
  const stats = sessionSummary(data,id)!;
  const rows = leaderboard(data.records,data.profiles,id);
  const records = data.records.filter(r => r.sessionId === id).reverse();
  const current = state.currentGame;
  const playing = inProgress(current);
  function nextGame() {
    if (playing) { go({ page: 'game' }); return; }
    if (current?.sessionId === id && current.players.every(p => data.profiles.some(profile => profile.id === p.profileId && !profile.archived))) {
      run(async () => {
        const result = await service.rematch();
        go(result.ok ? { page: 'game' } : { page: 'setup', sessionId: id, failure: result.reason });
      });
    } else go({ page: 'setup', sessionId: id });
  }
  return <Screen title={session.name} context={(archived ? date(session.startedAt) + ' – ' + date(session.endedAt!) : 'Active session') + ', ' + countLabel(stats.completedGames, 'game') + ' completed'}
    actions={archived ? <Confirm label="Delete session" title="Delete this session?" confirm="Delete session" danger
      detail="Its scores and game records will be deleted. Your word history stays intact." action={async () => { await service.deleteSession(id); home(); }} /> :
      <><Primary onClick={nextGame}>{playing ? 'Resume game' : 'Start next game'}</Primary>
      {playing && current?.sessionId === id ? <small>Finish or abandon this game before ending the session.</small> :
      <Confirm label="End session" title="End this session?" detail="The final standings and games will be available in Past sessions." confirm="End session"
        action={async () => { await service.endSession(id); home(); }} />}</>}>
    <section><h2>Leaderboard</h2>{!rows.length ? <p>Finish a game in this session to put points on the board.</p> :
      <table><thead><tr><th>Rank</th><th>Player</th><th>Pts</th><th>Games</th><th>Wins</th><th>Win %</th></tr></thead>
        <tbody>{rows.map(p => <tr key={p.profileId}><td>{p.rank}</td><td><button onClick={() => go({ page: 'profile', id: p.profileId })}>{p.name}</button></td>
        <td className="accent">{p.points}</td><td>{p.games}</td><td>{p.wins}</td><td>{percent(p.winRate)}</td></tr>)}</tbody></table>}</section>
    <section><h2>Game history</h2>{records.length ? records.map((r,i) => <button className="row link" key={r.gameId} onClick={() => go({ page: 'result', id: r.gameId })}>
      <span>Game {records.length - i}<small>{r.winner && r.winner !== 'draw' ? <Role faction={r.winner}>{outcome(r)}</Role> : outcome(r)}</small></span><Icon name="next" /></button>) : <p>No games recorded yet.</p>}</section>
    {!archived && <details><summary>Special roles <small>{rolesSummary(state.settings.game.specialRoles)}</small></summary>
      <SpecialRolesEditor playerCount={current?.sessionId === id ? current.players.length : data.lastRoster.length}
        note={playing && current?.sessionId === id ? 'Changes apply from the next game. The game in progress keeps its roles.' : 'Changes apply from the next game.'} /></details>}
    <details><summary>Session scoring {session.scoringLocked && <small>Locked</small>}</summary>
      {!archived && !session.scoringLocked ? <><Scoring value={scoring} change={change} /><button className="outline" disabled={!Object.values(scoring).every(Number.isInteger)}
        onClick={() => run(async () => { await service.updateSessionScoring(id,scoring); notify('Session scoring saved.'); })}>Save scoring</button></> :
        <Scoring value={session.scoring} />}</details>
    </Screen>;
}
export function Players() {
  const { state, service, go } = useApp();
  const { profiles } = state.competitive;
  const active = profiles.filter(p => !p.archived);
  const archived = profiles.filter(p => p.archived);
  const row = (p: typeof profiles[number]) => <button className="row link" key={p.id} onClick={() => go({ page: 'profile', id: p.id })}>{p.name}<Icon name="next" /></button>;
  return <Screen title="Players & stats" context="Keep a seat for everyone who plays." actions={
    <NameForm label="New player" button="Add player" save={name => service.addProfile(name)} />}>
    {active.length ? active.map(row) : <p>No players yet. Add the people at the table to get started.</p>}
    {!!archived.length && <details><summary>Archived players <small>{archived.length}</small></summary>{archived.map(row)}</details>}</Screen>;
}
function StatsSection({ title, stats }: { title: string; stats: ReturnType<typeof playerStats> }) {
  return <section><h2>{title}</h2>
    {!stats.games && <p>Play a scored game to start these stats.</p>}
    <dl>{Object.entries({ Points: stats.points, 'Base points': stats.points - stats.adjustmentPoints,
      'Adjustment points': signedPoints(stats.adjustmentPoints), Games: stats.games, Wins: stats.wins, 'Win rate': percent(stats.winRate),
      'Duel wins': stats.duelWins, 'Duel losses': stats.duelLosses,
      'First eliminated': stats.timesEliminatedFirst, 'Current win streak': stats.currentStreak, 'Longest win streak': stats.longestStreak }).map(([k,v]) =>
      <div className="row" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h3>By faction</h3>{factions.map(f => <div className="row" key={f}><Role faction={f} /><small>{countLabel(stats.byFaction[f].games, 'game')}, {countLabel(stats.byFaction[f].wins, 'win')}, {percent(stats.byFaction[f].winRate)}</small></div>)}
    <h3>By special role</h3>{(Object.keys(roleNames) as (keyof typeof roleNames)[]).map(role =>
      <div className="row" key={role}><span>{roleNames[role]}</span><small>{countLabel(stats.roleCounts[role], 'game')}</small></div>)}</section>;
}
export function Profile({ id }: { id: string }) {
  const { state, service, go, notify } = useApp();
  const data = state.competitive;
  const p = data.profiles.find(p => p.id === id);
  if (!p) return <Screen title="Player unavailable" />;
  return <Screen title={p.name} context={p.archived ? 'Archived player' : 'Player statistics'} actions={!p.archived &&
    <Confirm label="Archive player" title={'Archive ' + p.name + '?'} detail="Their scores stay in history. They will be hidden from game setup." confirm="Archive player" danger
      action={async () => { await service.archiveProfile(id); go({ page: 'players' }); }} />}>
    {data.activeSessionId && <StatsSection title="This session" stats={playerStats(data.records, id, { sessionId: data.activeSessionId }, data.sessions)} />}
    <StatsSection title="All time" stats={playerStats(data.records, id, 'all', data.sessions)} />
    {!p.archived && <details><summary>Rename player</summary><NameForm initial={p.name} label="Player name" button="Save" save={async name => {
      await service.renameProfile(id,name); notify('Player renamed.');
    }} /></details>}</Screen>;
}
