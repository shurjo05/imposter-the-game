import { useState } from 'react';
import type { AppService, Format } from '../app/appService';
import { pickFile, saveExport } from '../app/platform';
import { useApp } from './context';
import { LibraryTopics } from './LibraryTopics';
import { Confirm, countLabel, joinNames, NameForm, Provenance, Screen, Toggle, toggleItem } from './pieces';

type Report = Awaited<ReturnType<AppService['importFile']>>;
function ImportReport({ report }: { report: Report }) {
  const [open, setOpen] = useState(false);
  const { state } = useApp();
  const library = state.wordbank.libraries.find(l => l.id === report.libraryId);
  const size = report.accepted + report.linked;
  return <section aria-label="Import report"><h2>Import report</h2><p>{report.fileName}</p>
    <p className="notice" aria-live="polite">{library
      ? 'Added the library \u201c' + library.name + '\u201d with ' + countLabel(size, 'pair') +
        (report.linked ? ' (' + report.linked + ' already in other libraries, stored once).' : '.')
      : 'No library was added: the file had no usable pairs.'}</p>
    <dl>{Object.entries({ Processed: report.totalRecords, 'New pairs': report.accepted, 'Already in other libraries': report.linked,
      'Repeated in this file': report.exactDuplicates + report.nearDuplicates, Invalid: report.invalid, 'Unique pairs in bank': report.bankSizeAfter }).map(([label,n]) =>
      <div key={label} className="row"><dt>{label}</dt><dd>{n}</dd></div>)}</dl>
    {!!report.skipped.length && <><button className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide skipped entries' : 'Show skipped entries'}</button>
    {open && <ul>{report.skipped.map(e => <li key={e.index}>Row {e.index}: {e.detail}<small>{e.words.join(' / ')}</small></li>)}</ul>}</>}</section>;
}
export function WordBank() {
  const { service, state, run, notify } = useApp();
  const [report, setReport] = useState<Report>();
  const [exportId, setExportId] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [all, setAll] = useState(true);
  const stats = service.stats();
  const libs = state.wordbank.libraries;
  function importFile(format: Format) {
    run(async () => {
      const file = await pickFile(format);
      if (file) setReport(await service.importFile(file.name,file.text,format));
    });
  }
  function download(format: Format) {
    run(async () => {
      const file = service.exportBank(format,exportId ? [exportId] : undefined);
      await saveExport(file.fileName,file.text,format === 'csv' ? 'text/csv' : 'application/json');
    });
  }
  return <Screen title="Word bank" context={countLabel(stats.total, 'pair') + ', ' + stats.played + ' played, ' + stats.unplayed + ' unplayed'}
    actions={<div className="button-pair"><button className="primary" onClick={() => importFile('csv')}>Import CSV</button><button className="outline" onClick={() => importFile('json')}>Import JSON</button></div>}>
    {report && <ImportReport key={report.fileName + report.bankSizeAfter + report.accepted} report={report} />}
    <section><h2>Libraries</h2>{libs.map(l => {
      const counts = stats.libraries.find(c => c.libraryId === l.id)!;
      return <div key={l.id}><Toggle label={<>{l.name}<Provenance value={l.provenance} /></>} hint={countLabel(counts.total, 'pair') + ', ' + counts.played + ' played, ' + counts.unplayed + ' unplayed'}
        value={state.settings.filters.libraryIds.includes(l.id)} onChange={v => run(() => service.setLibraryEnabled(l.id,v))} />
        <LibraryTopics counts={counts} />
        {!l.bundled && <details><summary>Manage {l.name}</summary><NameForm label="Library name" initial={l.name} button="Rename" save={name => service.renameLibrary(l.id,name)} />
          <Confirm label="Remove library" title={'Remove ' + l.name + '?'} detail="This removes its pairs from your bank. Played pairs stay in word history." confirm="Remove library" danger
            action={async () => { await service.removeImportedLibrary(l.id); if (exportId === l.id) setExportId(''); }} /></details>}</div>;
    })}</section>
    <details><summary>Category counts</summary>{stats.categories.map(c => <div className="row" key={c.key}><span>{c.label}<small>{countLabel(c.total, 'pair')}, {c.played} played, {c.unplayed} unplayed</small></span></div>)}</details>
    <details><summary>Export pairs</summary><label>Library<select value={exportId} onChange={e => setExportId(e.target.value)}><option value="">All libraries</option>
    {libs.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
    <div className="button-pair"><button className="outline" onClick={() => download('csv')}>Export CSV</button><button className="outline" onClick={() => download('json')}>Export JSON</button></div></details>
    <details><summary>Reset word history</summary><label>Reset scope<select value={all ? 'all' : 'categories'} onChange={e => setAll(e.target.value === 'all')}>
      <option value="all">All categories</option><option value="categories">Selected categories</option></select></label>
      {!all && <div className="chips">{stats.categories.map(c => <button key={c.key} aria-pressed={categories.includes(c.key)}
        onClick={() => setCategories(toggleItem(categories,c.key))}>{c.label}</button>)}</div>}
      {all || categories.length ? <Confirm label="Reset history" title="Make played pairs available again?" confirm="Reset history" danger
        detail={('Reset ' + (all ? 'all word history' : joinNames(stats.categories.filter(c => categories.includes(c.key)).map(c => c.label))) + '. Your sessions and scores stay intact.')}
        action={async () => { await service.resetHistory(all ? 'all' : { categories }); notify('Word history reset.'); }} /> : <small>Choose at least one category.</small>}</details>
  </Screen>;
}
