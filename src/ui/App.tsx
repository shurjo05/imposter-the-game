import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AppService, inProgress } from '../app/appService';
import { exitApp, onDeviceBack, setPrivacy } from '../app/platform';
import { sessionSummary } from '../sessions';
import { AppContext, useApp, type Route } from './context';
import { Confirm, countLabel, Icon, joinNames, Primary, Screen } from './pieces';
import { NewSession, PastSessions, Players, Profile, SessionDetail } from './Competition';
import { Game, Results } from './Game';
import { Setup } from './Setup';
import { Settings } from './Settings';
import { WordBank } from './WordBank';

function Home() {
  const { state, go } = useApp();
  const playing = inProgress(state.currentGame);
  const active = state.competitive.activeSessionId ? sessionSummary(state.competitive,state.competitive.activeSessionId) : null;
  const leaders = active?.topScorers.map(p => p.name) ?? [];
  const destinations = [
    { page: 'players', icon: 'players', name: 'Players & stats' }, { page: 'past', icon: 'history', name: 'Past sessions' },
    { page: 'bank', icon: 'bank', name: 'Word bank' }, { page: 'settings', icon: 'settings', name: 'Settings' },
  ] as const;
  return <main className="screen home"><header><div className="home-mark"><Icon name="deck" /></div><h1>Undercover</h1>
    <p>Pass the phone. Give a clue.<br />Find the odd word out.</p></header>
    {active ? <button className="session-strip" onClick={() => go({ page: 'session', id: active.sessionId })}>
      <strong>{active.name}: {countLabel(active.completedGames, 'game')} played{leaders.length ? ', ' + joinNames(leaders) + (leaders.length === 1 ? ' leads' : ' share the lead') : ''}</strong>
      <span>Continue session <Icon name="next" /></span></button> :
      <button className="row link session-start" onClick={() => go({ page: 'newSession' })}><span><strong>Start session</strong><small>Keep score across games</small></span><Icon name="plus" /></button>}
    <nav aria-label="Game night" className="destinations">{destinations.map(d => <button className="row link" key={d.page} onClick={() => go({ page: d.page })}>
      <Icon name={d.icon} /><span>{d.name}</span><Icon name="next" /></button>)}</nav>
    <footer className="actions"><Primary onClick={() => go({ page: playing ? 'game' : 'setup' })}>{playing ? 'Resume game' : 'Start a game'}</Primary>
      <small className="version">Version {__APP_VERSION__}</small></footer></main>;
}
function Pages({ route }: { route: Route }) {
  const { state } = useApp();
  switch (route.page) {
    case 'home': return <Home />;
    case 'setup': return <Setup failure={route.failure} sessionId={route.sessionId} />;
    case 'game': return <Game />;
    case 'players': return <Players />;
    case 'profile': return <Profile id={route.id} />;
    case 'past': return <PastSessions />;
    case 'newSession': return <NewSession />;
    case 'session': return <SessionDetail id={route.id} />;
    case 'bank': return <WordBank />;
    case 'settings': return <Settings />;
    case 'result': {
      const record = state.competitive.records.find(r => r.gameId === route.id);
      return record ? <Results record={record} /> : <Screen title="Game unavailable" />;
    }
  }
}
function StorageState() {
  const { state, run, service } = useApp();
  if (state.error) return <Screen title="Couldn’t open saved data" context={state.error} back={false}
    actions={<Primary onClick={() => run(() => service.init())}>Try again</Primary>} />;
  if (!state.corruptKeys.length) return <Screen title="Opening the table…" context="Loading saved games on this device." back={false} />;
  return <Screen title="Recover saved data" context="Choose how to recover each unreadable document." back={false}>
    {state.corruptKeys.map(key => <section key={key}><h2>{key}</h2><button className="outline" onClick={() => run(() => service.recover(key,false))}>Try backup</button>
      <Confirm label="Start this data fresh (quarantine)" title={'Start ' + key + ' fresh?'} detail="The unreadable document and its backup will be kept in quarantine on this device."
        confirm="Quarantine and start fresh" danger action={() => service.recover(key,true)} /></section>)}</Screen>;
}
const homeRoute: Route = { page: 'home' };
export function App({ service }: { service: AppService }) {
  const state = useSyncExternalStore(service.subscribe,service.getSnapshot,service.getSnapshot);
  const [stack, setStack] = useState<Route[]>([]);
  const route = stack.at(-1) ?? homeRoute;
  if (state.ready && !stack.length) {
    const game = state.currentGame;
    const resolving = game?.phase.kind === 'resolving' || game?.announcementOrder !== undefined;
    setStack(resolving ? [{ page: 'home' }, { page: 'game' }] : [{ page: 'home' }]);
  }
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [toast, setToast] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const notify = useCallback((message: string) => {
    clearTimeout(timer.current);
    setToast(message);
    timer.current = setTimeout(() => setToast(''),5000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const run = useCallback((work: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    void Promise.resolve().then(work).catch(e => notify(e instanceof Error ? e.message : 'Could not complete the action. Try again.'))
      .finally(() => { lock.current = false; setBusy(false); });
  }, [notify]);
  const home = useCallback(() => setStack([{ page: 'home' }]), []);
  const go = useCallback((to: Route) => setStack(s => {
    if (to.page === 'game' || to.page === 'home') return to.page === 'game' ? [{ page: 'home' },to] : [to];
    if (to.page === 'session' && s.at(-1)?.page === 'newSession') return [...s.slice(0,-1),to];
    return [...s,to];
  }), []);
  const back = useCallback(() => {
    if (lock.current) return;
    if (route.page === 'game' && inProgress(service.getSnapshot().currentGame)) { notify('Use the on-screen controls.'); return; }
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (dialog) { dialog.dispatchEvent(new Event('cancel', { cancelable: true })); return; }
    if (route.page === 'home') exitApp();
    else setStack(s => s.slice(0,-1));
  }, [route.page,notify,service]);
  useEffect(() => {
    if (!history.state?.undercover) history.pushState({ undercover: true },'');
    function pop() { history.pushState({ undercover: true },''); back(); }
    window.addEventListener('popstate',pop);
    const off = onDeviceBack(back);
    return () => { off(); window.removeEventListener('popstate',pop); };
  }, [back]);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',state.settings.theme === 'dark' ? '#1B1424' : '#F7F1FB');
  }, [state.settings.theme]);
  useEffect(() => { window.scrollTo(0,0); }, [route,state.currentGame?.phase.kind]);
  useEffect(() => { setPrivacy(false); }, []);
  return <AppContext.Provider value={{ service, go, home, back, busy, run, notify }}>
    {state.ready ? <Pages key={route.page + ('id' in route ? route.id : '')} route={route} /> : <StorageState />}
    {toast && createPortal(<div className="toast" role="status">{toast}<button aria-label="Dismiss message" onClick={() => setToast('')}>×</button></div>, document.querySelector('dialog[open]') ?? document.body)}
  </AppContext.Provider>;
}
