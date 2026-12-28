import React, { useRef, useState } from 'react';
import { ArrowRight, Folder, Search, Sparkle } from 'lucide-react';
import { useAtomValue, useSetAtom } from 'jotai';
import { reportBookmarksAtom } from '../../research/reportBookmarks';
import { DraftLink, NextLink, SampleLink, StartCard, WorkspaceStatus } from './WorkspaceStart';
import { desktopPageAtom, openTrackingAtom, openReviewAtom, selectDesktopSymbolAtom, workspaceRefreshAtom } from '../../../atoms';
import { useFinagentClient } from '../../../client';
import { ResearchList, type DeskProps } from './ResearchDesk';
import { PairAssistant, usePair, useReviewText } from './ReviewWorkspace';

export function Archive({ index, names, aside, company }: Pick<DeskProps, 'index' | 'names'> & {
  aside: HTMLDivElement | null; company: string;
}) {
  const { tr, date, t } = useReviewText();
  const go = useSetAtom(desktopPageAtom);
  const track = useSetAtom(openTrackingAtom);
  const open = useSetAtom(openReviewAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const refresh = useSetAtom(workspaceRefreshAtom);
  const { research } = useFinagentClient();
  const [query, search] = useState('');
  const [tab, filter] = useState('all');
  const [group, groupBy] = useState('');
  const [sort, order] = useState('newest');
  const [edit, change] = useState<{ symbol: string; group: string }>();
  const current = useRef(edit);
  current.current = edit;
  const [target, focus] = useState<string>();
  const [failed, fail] = useState(false);
  const bookmarks = useAtomValue(reportBookmarksAtom);
  const archive = index.archive ?? [];
  const groups = [...new Set(archive.map(v => v.group).filter(Boolean))];
  const stocks = [...new Set(archive.map(v => v.symbol))];
  const versions = archive.filter(v => {
    const tracked = index.tracking?.rules.some(r => r.reportId === v.id && r.state === 'active');
    if (tab === 'bookmarked' && !bookmarks.has(v.id)) return false;
    if (tab === 'pending' && !v.pending) return false;
    if (tab === 'tracked' && !tracked) return false;
    return (!group || v.group === group) &&
      [v.symbol, names[v.symbol], v.group, v.id, index.summaries?.get(v.id)].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  if (sort === 'company') versions.sort((a,b) => a.symbol.localeCompare(b.symbol));
  const item = versions.find(v => v.id === target) ?? versions.find(v => v.symbol === company) ?? versions[0];
  const series = archive.filter(v => v.symbol === item?.symbol).reverse();
  const { pair, failed: unavailable } = usePair(item?.id);
  const decisions = index.tracking?.events.flatMap(e => e.decision && e.symbol === item?.symbol ? [e.decision] : []) ?? [];
  const effective = [...pair?.history ?? [], ...decisions].filter(h => series.some(v => v.id === h.reportId) &&
    series.findIndex(v => v.id === h.reportId) <= series.findIndex(v => v.id === item?.id)).sort((a,b) => b.at-a.at)[0];
  const list = new Set(versions.map(v => v.id));
  const searching = !!query.trim() && index.versions?.some(v => index.summaries?.has(v.id) === false);
  async function apply() {
    if (!edit) return;
    // The shown company can change while editing, so the edit keeps the one it was opened for.
    const result = await research?.review?.({ action: 'group', ...edit }).catch(() => null);
    if (current.current?.symbol === edit.symbol) fail(!result?.ok);
    if (!result?.ok) return;
    groupBy('');
    change(open => open === edit ? undefined : open);
    refresh(n => n+1);
  }
  if (!index.versions?.length && !archive.length) return <div data-testid="archive-view">
    <div data-testid="desktop-list-archive">
      {index.loading || index.incomplete || !index.versions
        ? <WorkspaceStatus error={index.loading ? undefined : t('workspaceStart.graphFailed')}/>
        : <StartCard kind="archive">
          <DraftLink/><SampleLink/>
          {!!index.runs?.length && <NextLink onClick={() => go('tasks')}>{t('workspaceStart.graphRuns')}</NextLink>}
        </StartCard>}
    </div>
  </div>;
  return <div className="rv ar" data-testid="archive-view">
    <header><h1>{t('navigation.archive')} <span>{stocks.length} {tr('companies')}</span></h1>
      <label><Search size={16}/><input aria-label={tr('search')} placeholder={tr('search')} data-testid="archive-search" value={query}
        onChange={e => { search(e.target.value); change(undefined); }}/></label>
      <select aria-label={tr('group')} value={group} data-testid="archive-filter" onChange={e => { groupBy(e.target.value); change(undefined); }}>
        <option value="">{tr('allGroups')}</option>{groups.map(g => <option key={g}>{g}</option>)}
      </select>
      <button className="td-outline" data-testid="archive-group" disabled={!item} onClick={() => {
        fail(false);
        change(edit || !item ? undefined : { symbol: item.symbol, group: item.group });
      }}>
        + {tr('newGroup')}</button></header>
    {edit && <form className="rv-actions" onSubmit={e => { e.preventDefault(); apply(); }}>
      {edit.symbol}<input data-testid="archive-name" placeholder={tr('groupHint')} value={edit.group} maxLength={40}
        onChange={e => change({ ...edit, group: e.target.value })}/>
      <button className="td-primary" data-testid="archive-apply">{tr('apply')}</button>
      {failed && <span role="alert">{tr('unavailable')}</span>}</form>}
    <nav>{['all','pending','tracked','bookmarked'].map(k => <button key={k} aria-pressed={tab === k} data-testid={'archive-'+k}
      onClick={() => { filter(k); change(undefined); }}>{tr(k)} {k === 'pending' && index.archive?.reduce((n, v) => n + v.pending, 0)}</button>)}
      <select aria-label={tr('sort')} value={sort} onChange={e => order(e.target.value)}>
        {['newest','company'].map(k => <option key={k} value={k}>{tr(k)}</option>)}
      </select></nav>
    {item && <article className="rv-card ar-card">
      <div className="rv-actions"><Sparkle className="td-gem" size={19}/><strong>{names[item.symbol] || item.symbol}</strong>
        {item.symbol} {item.group} {item.pending > 0 && <small>{item.pending} {tr('pending')}</small>}
        <button className="td-link" data-testid="archive-open" onClick={() => select(item.symbol, 'research', item.id)}>{tr('open')}<ArrowRight size={14}/></button></div>
      <h2>{tr('timeline')}</h2>
      <div className="ar-series">{series.map((v,i) => <button data-testid="archive-version" key={v.id} aria-pressed={v.id === item.id}
        title={v.id} onClick={() => { focus(v.id); filter('all'); search(''); }}>
        <span>v{i+1}　{date(v.generatedAt)}</span>
        <b>{v.unavailable ? tr('unavailable') : v.pending ? tr('pending')+' '+v.pending : !i ? tr('first') : tr('report')}</b>
        {v.id.slice(-6)}</button>)}</div>
      {effective && <p>{tr('currentDecision')} · v{effective.version} · {effective.text || tr(effective.choice)} · {effective.reason === effective.choice ? tr(effective.choice) : effective.reason}</p>}
      {unavailable && <p role="alert">{tr('unavailable')}</p>}
      <div className="rv-actions">
        {index.tracking?.events.filter(e => e.reportId === item.id && !e.decision && e.next).map(e =>
          <button className="td-primary" data-testid="archive-notice" key={e.id}
            onClick={() => track({ symbol: item.symbol, reportId: item.id, eventId: e.id })}>{tr('disclosure')}</button>)}
        {pair?.current.rows.some(r => r.topic || r.key === 'field:合同负债') && <button className="td-outline"
          data-testid="archive-tracking" onClick={() => track({ symbol: item.symbol, reportId: item.id })}>{t('tracking.manage')}</button>}
        {item.previousId && <button className="td-primary" data-testid="archive-compare" onClick={() => open({ symbol: item.symbol, reportId: item.id })}>
          {tr('compare')} · v{series.findIndex(v => v.id === item.previousId)+1} → v{series.indexOf(item)+1}</button>}
        <button className="td-outline" data-testid="archive-graph" onClick={() => select(item.symbol, 'graph', item.id)}>{t('navigation.graph')}</button>
        <span><Folder size={16}/> {series.length} {tr('versions')}</span>
      </div>
    </article>}
    {pair && <PairAssistant key={pair.current.reportId} pair={pair} aside={aside}/>}
    {archive.length > 0 && !versions.length ? <div className="ws-filter" data-testid="desktop-list-archive">
      <Search size={22}/><p role="status">{t(searching ? 'navigation.pending' : tab === 'pending' ? 'workspaceStart.noPending' : 'workspaceStart.noResults')}</p>
      <button className="td-outline" onClick={() => { filter('all'); search(''); groupBy(''); change(undefined); }}>
        {t('workspaceStart.reset')}
      </button>
    </div> : <ResearchList page="archive" names={names} index={!index.archive ? index : { ...index,
      versions: (index.versions ?? []).filter(v => list.has(v.id)).sort((a,b) => sort === 'company' ? a.symbol.localeCompare(b.symbol) : 0),
      allVersions: index.versions }} />}
  </div>;
}
