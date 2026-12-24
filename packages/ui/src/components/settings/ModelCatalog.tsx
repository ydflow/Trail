import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Search } from 'lucide-react';
import type { CustomProviderModel, ProviderCheckResult } from '@finagent/core';
import { matchModel } from './modelSettings';

type Test = NonNullable<ProviderCheckResult['tests']>[number];
type Props = {
  catalog: CustomProviderModel[];
  ids: Set<string>;
  defaultId: string;
  unlisted: Set<string>;
  choose: (ids: Set<string>) => void;
  tests: Test[];
  status: (row: Test) => string;
};

// Limit DOM nodes for large gateways. Search and bulk selection always use the full result.
const batch = 96;

export function ModelCatalog({ catalog, ids, defaultId, unlisted, choose, tests, status }: Props) {
  const { t } = useTranslation(undefined, { keyPrefix: 'settings.model' });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'selected' | 'failed'>('all');
  const [limit, setLimit] = useState(batch);
  const list = useRef<HTMLDivElement>(null);
  const results = new Map(tests.map(row => [row.modelId, row]));
  const failed = tests.filter(row => !row.ok).length;
  const only = filter === 'selected' && ids.size > 0;
  const failures = filter === 'failed' && failed > 0;
  const matches = catalog.filter(m => (!only || ids.has(m.id)) && (!failures || results.get(m.id)?.ok === false)
    && matchModel(query, m.id, m.name));
  const allChecked = matches.length > 0 && matches.every(m => ids.has(m.id));
  function resetList() {
    if (list.current) list.current.scrollTop = 0;
    setLimit(batch);
  }
  function show(next: typeof filter) {
    setFilter(next);
    resetList();
  }
  function select(next: Set<string>) {
    if (!next.size && only) show('all');
    choose(next);
  }
  function toggleResults() {
    const next = new Set(ids);
    for (const model of matches) {
      if (allChecked) next.delete(model.id);
      else next.add(model.id);
    }
    select(next);
  }

  return <>
    <div className="ms-flex ms-filters">
      <label className="ms-key"><Search/><input type="search" value={query} placeholder={t('filter')}
        onChange={e => { setQuery(e.target.value); resetList(); }} aria-label={t('filter')}/>
        {query.trim() && <span className="ms-count">{t('matching', { count: matches.length })}</span>}
      </label>
      <button aria-pressed={only} disabled={!ids.size} className="ms-link" onClick={() => show(only ? 'all' : 'selected')}>
        {only && <Check/>}{t('only')}
      </button>
      {(!allChecked || query.trim() || failures) && <button disabled={!matches.length} className="ms-link" onClick={toggleResults}>
        {t(allChecked ? 'clearResults' : 'all')}
      </button>}
      <button className="ms-link" disabled={!ids.size} onClick={() => select(new Set())}>{t('clear')}</button>
    </div>
    {tests.length > 0 && <div className="ms-flex ms-results">
      <span role="status">{t('testCounts', { ok: tests.length - failed, failed })}</span>
      {failed > 0 && <button className="ms-link" aria-pressed={failures} onClick={() => show(failures ? 'all' : 'failed')}>{t('failedOnly')}</button>}
    </div>}
    <div ref={list} className="ms-grid" data-testid="model-options">
      {matches.slice(0, limit).map(row => {
        const test = results.get(row.id);
        return <button key={row.id} aria-pressed={ids.has(row.id)} title={row.id} onClick={() => {
          const next = new Set(ids);
          if (next.has(row.id)) next.delete(row.id); else next.add(row.id);
          select(next);
        }}>
          <span className="ms-box">{ids.has(row.id) && <Check/>}</span>
          <span className="ms-model">{row.name}{row.name !== row.id && <small>{row.id}</small>}</span>
          {unlisted.has(row.id) && <small className="ms-unlisted">{t('outsideList')}</small>}
          {row.id === defaultId && !test && <small className="ms-count" aria-hidden="true">{t('readyDefault')}</small>}
          {test && <small className={test.ok ? 'ms-ok' : 'ms-bad'}>{status(test)}</small>}
        </button>;
      })}
      {limit < matches.length && <button className="ms-link ms-more" onClick={() => setLimit(limit + batch)}>
        {t('moreResults', { count: Math.min(batch, matches.length - limit) })}
      </button>}
    </div>
    {!matches.length && <div className="ms-empty">
      {t('emptySearch')}<button className="ms-link" onClick={() => { setQuery(''); show('all'); }}>{t('resetFilter')}</button>
    </div>}
  </>;
}
