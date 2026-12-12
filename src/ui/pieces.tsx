import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Faction, GameSettings } from '../core/game';
import type { LibraryProvenance } from '../words/types';
import { useApp } from './context';

const paths = {
  deck: 'M8 4 4 5a2 2 0 0 0-1.4 2.5l3.2 12a2 2 0 0 0 2.5 1.4l2-.6 M11 3h8a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M15 8l2.3 3.5L15 15l-2.3-3.5Z',
  players: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M17 4a4 4 0 0 1 0 8 M20 21v-2a4 4 0 0 0-2.5-3.7 M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  history: 'M4 10a8.5 8.5 0 1 1 .8 6 M3 4v6h6 M12 7v5l3 2',
  bank: 'M3 4h7v16H3z M13 5l4-1 4 15-4 1z M5 8h3 M5 16h3',
  settings: 'M3 7h8m4 0h6 M3 17h3m4 0h11 M15 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z M10 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  back: 'm14 5-7 7 7 7', next: 'm9 6 6 6-6 6', plus: 'M12 5v14M5 12h14',
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
export const names: Record<Faction,string> = { civilian: 'Civilian', undercover: 'Undercover', mrwhite: 'Mr. White' };
export function Role({ faction, children }: { faction: Faction; children?: ReactNode }) {
  return <span className={'role ' + faction}><svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16">
    {faction === 'undercover' ? <path d="m10 1 9 9-9 9-9-9Z" fill="currentColor" /> :
    <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="2.2" fill={faction === 'mrwhite' ? 'none' : 'currentColor'} />}
  </svg>{children ?? names[faction]}</span>;
}
export function Provenance({ value }: { value: LibraryProvenance }) {
  return <small>{({ verified: '✓ Verified', generated: 'AI-generated', imported: 'Imported' })[value]}</small>;
}
export function Screen({ title, children, actions, back = true, context }: {
  title: ReactNode; children?: ReactNode; actions?: ReactNode; back?: boolean; context?: ReactNode;
}) {
  const app = useApp();
  const footer = useRef<HTMLElement>(null);
  const hasActions = Boolean(actions);
  useLayoutEffect(() => {
    const bar = footer.current;
    if (!bar) return;
    const reserveSpace = () => bar.parentElement?.style.setProperty('--actions-height', bar.offsetHeight + 'px');
    reserveSpace();
    const observer = new ResizeObserver(reserveSpace);
    observer.observe(bar, { box: 'border-box' });
    return () => observer.disconnect();
  }, [hasActions]);
  return <main className={hasActions ? 'screen with-actions' : 'screen'}>{back && <nav><button className="back" onClick={app.back}><Icon name="back" />Back</button></nav>}
    <header><h1>{title}</h1>{context && <p className="secondary">{context}</p>}</header>
    <div className="body">{children}</div>{actions && <footer ref={footer} className="actions">{actions}</footer>}</main>;
}
export function Primary({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  const { busy } = useApp();
  return <button className="primary" disabled={busy || disabled} onClick={onClick}>{children}</button>;
}
export function Toggle({ label, value, onChange, hint, disabled }: { label: ReactNode; value: boolean; onChange: (v: boolean) => void; hint?: ReactNode; disabled?: boolean }) {
  return <label className={'toggle row' + (disabled ? ' unavailable' : '')}><span>{label}{hint && <small>{hint}</small>}</span>
    <input type="checkbox" role="switch" checked={value} disabled={disabled} onChange={e => onChange(e.target.checked)} /></label>;
}
export function Sheet({ title, close, children }: { title: ReactNode; close?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-labelledby={id} onCancel={e => { e.preventDefault(); close?.(); }}>
    <div className="sheet"><h2 id={id}>{title}</h2>{children}{close && <button className="text-button" onClick={close}>Cancel</button>}</div>
  </dialog>;
}
export function Confirm({ label, title, detail, confirm, action, danger }: {
  label: ReactNode; title: string; detail: string; confirm: string; action: () => Promise<unknown>; danger?: boolean;
}) {
  const [open, show] = useState(false);
  const { run } = useApp();
  return <><button className={'text-button' + (danger ? ' danger' : '')} onClick={() => show(true)}>{label}</button>
    {open && <Sheet title={title} close={() => show(false)}><p>{detail}</p><Primary onClick={() => { show(false); run(action); }}>{confirm}</Primary></Sheet>}</>;
}
export function NameForm({ label, button, initial = '', save }: { label: string; button: string; initial?: string; save: (name: string) => Promise<unknown> }) {
  const [name, setName] = useState(initial);
  const { run, busy } = useApp();
  return <form onSubmit={e => { e.preventDefault(); run(async () => { await save(name); setName(''); }); }}>
    <label>{label}<span className="inline-form"><input value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
    <button className="outline" disabled={busy || !name.trim()}>{button}</button></span></label></form>;
}
export function Stepper({ label, name, value, change, max = 20 }: { label: ReactNode; name: string; value: number; change: (n: number) => void; max?: number }) {
  return <div className="row"><span>{label}</span><div className="stepper"><button aria-label={'Decrease ' + name} disabled={value <= 0} onClick={() => change(value - 1)}>−</button>
    <output aria-label={name}>{value}</output><button aria-label={'Increase ' + name} disabled={value >= max} onClick={() => change(value + 1)}>+</button></div></div>;
}
export function GameOptions({ value, change }: { value: GameSettings; change: (v: GameSettings) => void }) {
  return <><Stepper label={<Role faction="undercover" />} name="Undercover count" value={value.undercoverCount} change={n => change({ ...value, undercoverCount: n })} />
    <Stepper label={<Role faction="mrwhite" />} name="Mr. White count" value={value.mrWhiteCount} change={n => change({ ...value, mrWhiteCount: n })} />
    <Toggle label="Reveal eliminated faction" value={value.revealEliminatedFaction} onChange={v => change({ ...value, revealEliminatedFaction: v })} />
    <Toggle label="Random starting player" value={value.randomStartingPlayer} onChange={v => change({ ...value, randomStartingPlayer: v })} /></>;
}
export function joinNames(names: readonly string[]) {
  if (names.length < 2) return names.join('');
  return names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
}
export function countLabel(count: number, noun: string) {
  return count + ' ' + noun + (Math.abs(count) === 1 ? '' : 's');
}
export function toggleItem<T>(items: T[], item: T) {
  return items.includes(item) ? items.filter(x => x !== item) : [...items, item];
}
export const percent = (rate: number | null) => rate === null ? '–' : Math.round(rate * 100) + '%';
export const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
