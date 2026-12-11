import { useState } from 'react';
import license from '../../data/source/masjv/LICENSE?raw';
import { useApp } from './context';
import { GameOptions, Primary, Role, Screen, Toggle } from './pieces';
import { roleRules } from './specialRoles';

export function Settings() {
  const { state, service, run, notify } = useApp();
  const { settings } = state;
  const [game, change] = useState(settings.game);
  const [cooldown, setCooldown] = useState(String(settings.selection.wordCooldownGames));
  const valid = /^\d+$/.test(cooldown) && Number(cooldown) <= 200;
  return <Screen title="Settings" actions={<Primary disabled={!valid} onClick={() => run(async () => {
    await service.updateSettings({ game, selection: { ...settings.selection, wordCooldownGames: Number(cooldown) } }); notify('Defaults saved.');
  })}>Save defaults</Primary>}>
    <Toggle label="Light theme" value={settings.theme === 'light'} onChange={light => run(() => service.updateSettings({ theme: light ? 'light' : 'dark' }))} />
    <section><h2>Game defaults</h2><GameOptions value={game} change={change} />
      <label>Word cooldown<input type="number" inputMode="numeric" min="0" max="200" value={cooldown} onChange={e => setCooldown(e.target.value)} /></label>
      <small>Games to wait before reusing an individual word. Choose 0 to 200. A played pair stays out until you reset history.</small>
      {!valid && <p role="alert">Enter a whole number from 0 to 200.</p>}</section>
    <details><summary>How to play</summary><p>Pass the phone and privately check your card. Give one clue each, discuss, then vote out one player per round.</p>
      <p><Role faction="civilian" /> players share a word. They win when at least one survives and every other faction is out.</p>
      <p><Role faction="undercover" /> players share a different word. They win when at least one survives, no <Role faction="mrwhite" /> remains, and they equal or outnumber the civilians.</p>
      <p><Role faction="mrwhite" /> gets no word. When voted out, they win immediately by guessing the civilian word. A sole surviving Mr. White also wins.</p>
      <p>Resolve linked eliminations, revenge picks and guesses before checking the survivors. Keep voting while multiple Mr. Whites remain alone. The game is a draw if nobody survives or no further elimination is possible without a winner.</p>
      <h3>Special roles</h3>{roleRules.map(role => <div className="row" key={role.type}><div><strong>{role.name}</strong><small>{role.rule}</small></div></div>)}</details>
    <details><summary>Attribution & licenses</summary>{state.wordbank.libraries.map(l => <div className="row" key={l.id}><span>{l.name}<small>{l.source}</small><small>{l.license}</small></span></div>)}
      <h3>Community Classics license</h3><p className="license">{license}</p></details><small>Undercover {__APP_VERSION__}</small>
  </Screen>;
}
