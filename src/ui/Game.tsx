import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { privateRoleInfo, publicView, type GameState, type PublicPlayerView } from '../core/game';
import type { SavedGame } from '../app/appService';
import { onBackground, setPrivacy } from '../app/platform';
import { DEFAULT_SCORING, leaderboard, withScoringDefaults, type GameRecord } from '../sessions';
import { useApp } from './context';
import { Confirm, Primary, Role, Screen, Sheet } from './pieces';
import { rolesSummary, SpecialRolesEditor } from './SpecialRolesEditor';
import { eliminationCause, playerName, roleNames, signedPoints } from './specialRoles';

/** How long a player holds the button before their card turns. */
const HOLD_MS = 400;

/** In a session, change the special roles for the next game without leaving the table. */
function NextGameRoles({ playerCount }: { playerCount: number }) {
  const { state } = useApp();
  const [open, setOpen] = useState(false);
  return <><button className="text-button" onClick={() => setOpen(true)}>Special roles for next game: {rolesSummary(state.settings.game.specialRoles)}</button>
    {open && <Sheet title="Special roles for the next game" close={() => setOpen(false)}>
      <SpecialRolesEditor playerCount={playerCount} note="This game keeps its roles. Changes apply from the next game." />
      <Primary onClick={() => setOpen(false)}>Done</Primary></Sheet>}</>;
}

/** Throw away this deal and hand the same table fresh words (and fresh roles). Nobody scores the discarded deal. */
function Redeal() {
  const { service, go } = useApp();
  return <Confirm label="Deal new words" title="Deal new words?"
    detail="This deal ends without points and everyone gets a new card. Words already shown stay in word history so they won't come back soon."
    confirm="Deal new words" action={async () => {
      await service.gameAction({ type: 'abandon' });
      const result = await service.rematch();
      go(result.ok ? { page: 'game' } : { page: 'setup', failure: result.reason });
    }} />;
}

function Abandon() {
  const { service } = useApp();
  return <Confirm label="Abandon game" title="Abandon this game?" detail="No one earns points. If anyone revealed a word, this pair stays in word history."
    confirm="Abandon game" danger action={() => service.gameAction({ type: 'abandon' })} />;
}

function PrivateCard({ name, progress, word, role, host, reveal, advance }: {
  name: string; progress: string; word: string | null; host?: boolean; reveal: () => Promise<unknown>; advance: () => Promise<unknown>;
  role?: ReturnType<typeof privateRoleInfo>;
}) {
  const { run, busy } = useApp();
  const [visible, setVisible] = useState(false);
  const [holding, setHolding] = useState(false);
  const [snap, setSnap] = useState(true);
  const [count, setCount] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const countdown = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const epoch = useRef(0);
  const stopTimers = useCallback(() => {
    clearTimeout(timer.current); clearInterval(countdown.current);
    timer.current = undefined;
  }, []);
  const invalidate = useCallback(() => { epoch.current++; stopTimers(); }, [stopTimers]);
  const cancel = () => { stopTimers(); setHolding(false); };
  useEffect(() => {
    const hide = () => {
      invalidate();
      flushSync(() => { setVisible(false); setHolding(false); setSnap(true); });
    };
    const off = onBackground(hide);
    return () => { invalidate(); off(); };
  }, [invalidate]);
  function begin() {
    if (busy || visible || timer.current !== undefined || document.hidden) return;
    const generation = epoch.current;
    setHolding(true);
    setCount(4);
    countdown.current = setInterval(() => setCount(c => Math.max(0,c - 1)),100);
    timer.current = setTimeout(() => {
      cancel();
      run(async () => {
        await setPrivacy(true);
        if (generation !== epoch.current || document.hidden) return;
        await reveal();
        if (generation === epoch.current && !document.hidden) { setSnap(false); setVisible(true); }
      });
    },HOLD_MS);
  }
  function hideNext() {
    setVisible(false);
    run(advance);
  }
  return <main className="screen private"><header><p className="secondary">{progress}</p>
    <p>{host ? 'Private word check for' : 'Pass the phone to'}</p><h1 className="pass-name">{name}</h1></header>
    <div className="card-space"><div className={'secret-card' + (visible ? ' turned' : '') + (snap ? ' snap' : '')}>
      <div className="card-back" aria-hidden="true"><div className="card-inset"><span className="card-diamond" /></div></div>
      <div className={'card-face' + (role ? ' with-role' : '')}>{visible && <>
        {word === null ? <><h2><Role faction="mrwhite">You’re Mr. White</Role></h2><p>You have no word. Listen closely and blend in.</p></> :
          <><strong className="secret-word">{word}</strong><small>Only you can see this.</small></>}
        {role && <div className="card-role"><strong>{role.roleName}</strong><small>{role.description}</small></div>}
      </>}</div>
    </div></div>
    <footer className="actions">{visible ? <Primary onClick={hideNext}>{host ? 'Hide the word' : 'Hide and pass on'}</Primary> :
      <button className={'primary hold' + (holding ? ' holding' : '')} disabled={busy}
        onPointerDown={e => { if (e.button === 0 && e.isPrimary) { e.currentTarget.setPointerCapture(e.pointerId); begin(); } }}
        onPointerUp={cancel} onPointerCancel={cancel} onLostPointerCapture={cancel} onBlur={cancel} onContextMenu={e => e.preventDefault()}
        onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) begin(); } }}
        onKeyUp={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); cancel(); } }}>
        Hold to reveal <svg className="reveal-progress" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><circle className="fill" cx="12" cy="12" r="9" pathLength="100" /></svg>
        {holding && <span className="countdown">{(count / 10).toFixed(1)}s</span>}</button>}
      {host ? <button className="text-button" onClick={() => run(advance)}>Return to guess</button> : !visible && <><Redeal /><Abandon /></>}</footer></main>;
}

function Discussion({ game }: { game: GameState }) {
  const { run, service } = useApp();
  const [selecting, select] = useState(false);
  const [vote, setVote] = useState<string>();
  const view = publicView(game);
  const alive = view.players.filter(p => p.alive);
  const ghosts = view.players.filter(p => p.ghost);
  const out = view.players.filter(p => !p.alive && !p.ghost);
  const target = alive.find(p => p.profileId === vote);
  function eliminatedRow(p: PublicPlayerView) {
    const event = game.eliminations.find(e => e.profileId === p.profileId);
    return <div className="row" key={p.profileId}><span>{p.name}<small>{event && eliminationCause(event, view.players)}</small></span>
      {p.faction && <Role faction={p.faction} />}</div>;
  }
  return <Screen title={'Round ' + view.round} context="Give a clue about your word. Listen for the odd one out, then vote together." back={false}
    actions={<><Primary onClick={() => select(true)}>Record elimination</Primary><Redeal />{game.sessionId && <NextGameRoles playerCount={game.players.length} />}<Abandon /></>}>
    {view.memePerformerId && <p className="notice"><strong>{playerName(view.players, view.memePerformerId)} mimes their clue this round</strong><small>No talking during the mime.</small></p>}
    <section><h2>At the table <span className="count">{alive.length} playing</span></h2>{alive.map(p => <div className="row" key={p.profileId}>
      <span>{p.name}</span>{p.profileId === view.startingPlayerId && <span className="accent">Starts the round</span>}</div>)}</section>
    {ghosts.length > 0 && <section><h2>Ghosts</h2><small>Each ghost still talks and votes.</small>{ghosts.map(eliminatedRow)}</section>}
    {(out.length > 0 || !ghosts.length) && <section><h2>Eliminated</h2>{out.length ? out.map(eliminatedRow) : <p>No one is out yet.</p>}</section>}
    {selecting && <Sheet title="Who did the table vote out?" close={() => select(false)}>{alive.map(p =>
      <button className="row link" key={p.profileId} onClick={() => { select(false); setVote(p.profileId); }}>Vote out {p.name}</button>)}</Sheet>}
    {target && <Sheet title={<>Vote out <span className="strike">{target.name}</span>?</>} close={() => setVote(undefined)}>
      <p>This records the table’s vote for round {view.round}.</p><Primary onClick={() => {
        run(async () => { await service.gameAction({ type: 'eliminate', profileId: target.profileId }); setVote(undefined); });
      }}>Confirm: {target.name} is out</Primary></Sheet>}
  </Screen>;
}
function Revenge({ game, revengerId }: { game: SavedGame; revengerId: string }) {
  const { service, run } = useApp();
  const targets = publicView(game).players.filter(p => p.alive && p.profileId !== revengerId);
  const target = targets.find(p => p.profileId === game.revengeTargetId);
  const select = (id?: string) => run(() => service.selectRevengeTarget(revengerId, id));
  return <Screen back={false} title={playerName(game.players, revengerId) + ' takes revenge'}
    context="Choose one surviving player to take out with you." actions={<Abandon />}>
    {targets.map(p => <button className="row link" key={p.profileId} onClick={() => select(p.profileId)}>{p.name}</button>)}
    {target && <Sheet title={'Take ' + target.name + ' out?'} close={() => select()}>
      <p>This uses the Revenger’s only pick.</p>
      <Primary onClick={() => run(() => service.gameAction({ type: 'revenger_pick', profileId: revengerId, targetId: target.profileId }))}>Confirm pick</Primary>
    </Sheet>}
  </Screen>;
}
function Guess({ game }: { game: GameState }) {
  const { service, run } = useApp();
  const [peek, setPeek] = useState<'closed'|'confirm'|'private'>('closed');
  const player = game.players.find(p => p.profileId === game.pending[0]?.profileId)!;
  useEffect(() => onBackground(() => flushSync(() => setPeek('closed'))), []);
  if (peek === 'private') return <PrivateCard host name="the host" progress="Mr. White’s guess" word={game.pair.civilianWord}
    reveal={async () => undefined} advance={async () => setPeek('closed')} />;
  const guess = (correct: boolean) => run(() => service.gameAction({ type: 'mrwhite_guess', profileId: player.profileId, correct }));
  return <Screen back={false} title={<>{player.name} was <Role faction="mrwhite" /></>} context="They say their guess out loud. The host checks it privately."
    actions={<><Primary onClick={() => guess(true)}>Correct</Primary><button className="outline" onClick={() => guess(false)}>Wrong</button><Abandon /></>}>
    <button className="text-button" onClick={() => setPeek('confirm')}>Host: peek at the word</button>
    {peek === 'confirm' && <Sheet title="Only the host should look" close={() => setPeek('closed')}><p>Turn the phone away from the table before opening the private card.</p>
    <Primary onClick={() => setPeek('private')}>Open private reveal</Primary></Sheet>}</Screen>;
}
export function outcome(record: GameRecord) {
  if (record.status === 'abandoned') return 'Game abandoned';
  switch (record.winner) {
    case 'civilian': return 'Civilians win';
    case 'undercover': return 'Undercover wins';
    case 'mrwhite': return record.guesses.some(g => g.correct) ? 'Mr. White guessed it' : 'Mr. White wins';
    default: return 'It’s a draw';
  }
}
export function Results({ record, live }: { record: GameRecord; live?: boolean }) {
  const { state, service, run, go, home } = useApp();
  const totals = record.sessionId ? leaderboard(state.competitive.records,state.competitive.profiles,record.sessionId) : [];
  const showWords = record.status !== 'abandoned' || state.history.events.some(event => event.gameId === record.gameId) ||
    (state.currentGame?.gameId === record.gameId && state.currentGame.pairConsumed);
  const winner = record.winner;
  const duel = record.duelOutcome;
  const scoring = withScoringDefaults(record.scoring);
  const title = winner && winner !== 'draw' ? <Role faction={winner}>{outcome(record)}</Role> : outcome(record);
  return <Screen title={<span className="result-heading">{title}</span>} context={state.competitive.sessions.find(s => s.id === record.sessionId)?.name ?? 'Standalone game'} back={!live}
    actions={<>{live && <Primary onClick={() => run(async () => {
      const result = await service.rematch();
      if (result.ok) go({ page: 'game' }); else go({ page: 'setup', failure: result.reason, sessionId: record.sessionId });
    })}>Play again</Primary>}{live && record.sessionId && <NextGameRoles playerCount={record.players.length} />}<button className="text-button" onClick={home}>Home</button></>}>
    {showWords && <div className="pair-cards">{(['civilian','undercover'] as const).map(f =>
      <div key={f}><Role faction={f}>{f === 'civilian' ? 'Civilian word' : 'Undercover word'}</Role><strong>{f === 'civilian' ? record.pair.civilianWord : record.pair.undercoverWord}</strong></div>)}</div>}
    {duel && <section><h2>Duel outcome</h2>{'winnerId' in duel ?
      <p>{playerName(record.players, duel.winnerId)} outlasted {playerName(record.players, duel.loserId)}{record.status === 'abandoned' ?
        '. No points awarded.' : ': ' + signedPoints(scoring.duelistWin) + ' / ' + signedPoints(scoring.duelistLoss)}</p> :
      <p>Both duelists fell in the same round. Neither earns a duel adjustment.</p>}</section>}
    <section><h2>Table results</h2>{record.players.map(p => <div key={p.profileId} className="row"><div><strong>{p.name}</strong>{p.role && <span className="count">{roleNames[p.role]}</span>}
      <small><Role faction={p.faction} />{showWords && p.word && ', ' + p.word}</small></div>
      <div className="numeric"><b className={p.totalPoints ? 'accent' : 'dim'}>{signedPoints(p.totalPoints)}</b>
        {p.adjustments.length > 0 && <small>{p.basePoints} for the game, {p.adjustments.map(a => signedPoints(a.points)).join(' ')} for the duel</small>}
        {record.sessionId && <small>{totals.find(t => t.profileId === p.profileId)?.points ?? 0} in session</small>}</div></div>)}</section>
    <section><h2>Elimination order</h2>{record.eliminations.length ? <ol>{record.eliminations.map(e => <li key={e.order}>
      {playerName(record.players, e.profileId)} <small>Round {e.round}, {eliminationCause(e, record.players)}</small></li>)}</ol> : <p>No one was eliminated.</p>}</section></Screen>;
}
export function Game() {
  const { state, service, home, run } = useApp();
  const game = state.currentGame;
  const phase = game?.phase;
  const protect = phase?.kind === 'reveal' || phase?.kind === 'resolving';
  useEffect(() => { setPrivacy(protect); return () => { void setPrivacy(false); }; }, [protect]);
  if (!game || !phase) return <Screen title="No current game" actions={<Primary onClick={home}>Home</Primary>} />;
  const announcement = game.eliminations.find(e => e.order === game.announcementOrder);
  if (announcement) {
    const name = playerName(game.players, announcement.profileId);
    const trigger = playerName(game.players, announcement.triggeredBy);
    return <Screen back={false} title={'Round ' + announcement.round}><Sheet title={name + ' is out'}>
      <p>{announcement.cause === 'lovers' ? name + ' was in love with ' + trigger + ' and leaves too.' :
        trigger + ' took ' + name + ' out with them.'}</p>
      <Primary onClick={() => run(() => service.acknowledgeElimination(game.gameId, announcement.order))}>Continue</Primary>
    </Sheet></Screen>;
  }
  if (phase.kind === 'reveal') {
    const player = game.players[phase.index]!;
    const role = privateRoleInfo(game, player.profileId);
    if (role) {
      role.description = role.description.replace(role.roleName + '. ', '');
      if (player.role === 'duelist') {
        const session = state.competitive.sessions.find(s => s.id === game.sessionId);
        const scoring = withScoringDefaults(session?.scoring ?? DEFAULT_SCORING);
        role.description = 'Your rival is ' + role.partnerName + '. ' + signedPoints(scoring.duelistWin) + ' if they fall first, ' +
          signedPoints(scoring.duelistLoss) + ' if you do. Neither scores for the duel if both fall this round.';
      }
    }
    return <PrivateCard key={player.profileId} name={player.name} word={player.word} role={role} progress={(phase.index + 1) + ' of ' + game.players.length}
      reveal={() => service.gameAction({ type: 'reveal_show' })} advance={() => service.gameAction({ type: 'reveal_hide_next' })} />;
  }
  if (phase.kind === 'discussion') return <Discussion game={game} />;
  if (phase.kind === 'resolving') {
    const pending = game.pending[0]!;
    return pending.kind === 'revenger_pick' ? <Revenge game={game} revengerId={pending.profileId} /> : <Guess key={pending.profileId} game={game} />;
  }
  const record = state.competitive.records.find(r => r.gameId === game.gameId);
  return record ? <Results record={record} live /> : <Screen back={false} title="Saving results…" />;
}
