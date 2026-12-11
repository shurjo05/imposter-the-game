import { ADULT_CATEGORY_KEY } from '../selection';
import type { LibraryStats } from '../words/bank';
import { useApp } from './context';
import { joinNames, Toggle } from './pieces';

export function LibraryTopics({ counts }: { counts: LibraryStats }) {
  const { service, state, run } = useApp();
  const { categories, libraryId } = counts;
  const excluded = new Set(state.settings.filters.excludedTopics?.[libraryId]);
  const off = categories.filter(c => excluded.has(c.key));
  const summary = off.length > 2 ? off.length + ' topics off' : joinNames(off.map(c => c.label)) + ' off';
  return <details className="library-topics">
    <summary>Topics: {categories.length - off.length} of {categories.length} on{off.length > 0 && <small>{summary}</small>}</summary>
    {categories.map(c => <Toggle key={c.key} label={c.label} value={!excluded.has(c.key)}
      hint={c.unplayed + ' unplayed of ' + c.total + (c.key === ADULT_CATEGORY_KEY ? '. Requires Include adult humor.' : '')}
      onChange={enabled => run(() => service.setTopicEnabled(libraryId, c.key, enabled))} />)}
  </details>;
}
