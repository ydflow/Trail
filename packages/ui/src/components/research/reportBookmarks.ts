import { atom } from 'jotai';
import { readPersisted, writePersisted } from '../../lib/persistedPrefs';

// Only keep report IDs. The archive remains the source of visible versions.
const key = 'reportBookmarks';
const saved = readPersisted<unknown>(key, []);
const ids = atom<ReadonlySet<string>>(new Set(
  Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : []
));

export const reportBookmarksAtom = atom(
  get => get(ids),
  (get, set, reportId: string) => {
    const next = new Set(get(ids));
    if (next.has(reportId)) next.delete(reportId);
    else next.add(reportId);
    if (!writePersisted(key, [...next])) return false;
    set(ids, next);
    return true;
  }
);
