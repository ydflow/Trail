import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ArrowUpRight, ChevronLeft, ChevronRight, FileText, GitCompare, Maximize, Minus, Plus,
  Scan, Search, SlidersHorizontal, Sparkle, Store, TextQuote, Waypoints, X } from 'lucide-react';
import { compareJudgments, judgmentGraph, type Judgment, type JudgmentGraph, type JudgmentLink, type ResearchReport } from '@finagent/core';
import { openTrackingAtom, openReviewAtom, agentPanelVisibleAtom, researchDetailAtom, selectDesktopSymbolAtom } from '../../../atoms';
import { useFinagentClient } from '../../../client';
import { Dialog } from '../../primitives/Dialog';
import { FilingViewer } from '../../filings/FilingViewer';
import { GraphStart } from './GraphStart';
import { WorkspaceStatus } from './WorkspaceStart';
import { supplementAtom } from './NewResearch';
import type { DesktopIndex } from './useDesktopData';

export function rememberGraphNode(report: string, node: string) {
  try { localStorage.setItem('trail.graph.selection', JSON.stringify({ report, node })); } catch { /* private profile */ }
}

type Props = { report?: ResearchReport; index: DesktopIndex; toolbar?: HTMLDivElement | null };
export function ReportWorkspace({ report, index, toolbar }: Props) {
  const { research } = useFinagentClient();
  const [pair, setPair] = useState<{ now: JudgmentGraph; prior?: JudgmentGraph }>();
  const [error, fail] = useState(false);
  const [nonce, refresh] = useState(0);
  const versions = index.versions?.filter(v => v.symbol === report?.symbol).sort((a,b) => b.generatedAt - a.generatedAt) ?? [];
  const parent = report?.verification?.parentId ?? versions[versions.findIndex(v => v.id === report?.id) + 1]?.id;
  useEffect(() => {
    let disposed = false;
    fail(false);
    setPair(undefined);
    async function read(item: ResearchReport) {
      if (!item.verification) return judgmentGraph(item);
      const check = await research?.checkReport?.({ action: 'read', reportId: item.id });
      if (!check?.ok) throw new Error();
      return judgmentGraph(item, check.data);
    }
    async function load() {
      if (!report) return;
      const now = await read(report);
      let prior: JudgmentGraph | undefined;
      if (parent) {
        const previous = await research?.getReport({ reportId: parent });
        if (!previous?.ok || previous.data?.id !== parent || previous.data.symbol !== report.symbol) throw new Error();
        prior = await read(previous.data);
      }
      if (!disposed) setPair({ now, prior });
    }
    void load().catch(() => { if (!disposed) fail(true); });
    return () => { disposed = true; };
  }, [research, report, parent, nonce]);

  return <div className="jg" data-testid="desktop-graph" data-report-id={report?.id}>
    {error || !report ? <GraphStart index={index} failed={error} retry={() => refresh(n => n + 1)}/>
      : !pair || pair.now.reportId !== report.id ? <WorkspaceStatus/>
        : <Canvas event={index.tracking?.events.find(e => e.reportId === report.id && !e.decision && e.next)} reviews={index.reviews} report={report} {...pair} toolbar={toolbar} versions={versions.map(v => v.id)} />}
  </div>;
}

type Copy = (key: string) => string;
export function judgmentText(row: Judgment, tr: Copy): string {
  if (row.text) return row.text;
  if (row.state === 'withdrawn') return tr('closed');
  if (row.state === 'missing') return tr('unavailable');
  if (row.topic === 'terms' && row.state === 'verified') return tr('clauseWhy');
  if (row.topic) return tr(row.topic + 'Text');
  return row.links.map(l => [l.period, l.value, l.unit].join(' ')).join(' · ');
}

function Canvas({ event, reviews, report, now, prior, versions, toolbar }: {
  event?: import('@finagent/core').DisclosureEvent; reviews: number | null; report: ResearchReport; now: JudgmentGraph; prior?: JudgmentGraph; versions: string[]; toolbar?: HTMLDivElement | null;
}) {
  const { t, i18n } = useTranslation();
  const tr = (k: string) => t('judgment.' + k);
  const rows = useMemo(() => compareJudgments(prior, now), [prior, now]);
  const affected = rows.filter(r => r.changed);
  const [all, expand] = useState(!affected.length);
  const [filter, toggle] = useState(false);
  const [query, search] = useState('');
  const [offset, move] = useState(0);
  const [sourcePage, turn] = useState(0);
  const [zoom, scale] = useState<number>();
  const [full, maximize] = useState(false);
  const [file, inspect] = useState<JudgmentLink>();
  const [question, ask] = useState('');
  const [answer, show] = useState('');
  const [summary, read] = useState(false);
  const track = useSetAtom(openTrackingAtom);
  const review = useSetAtom(openReviewAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const setDetail = useSetAtom(researchDetailAtom);
  const setVisible = useSetAtom(agentPanelVisibleAtom);
  const supplement = useSetAtom(supplementAtom);
  const title = (row: Judgment) => row.topic ? tr(row.topic) : row.title;
  const action = (row: Judgment) => row.topic === 'terms' ? tr('askTerms') : row.topic ? tr('askDemand') : title(row) + ' · ' + judgmentText(row, tr);
  const match = query.trim().toLowerCase();
  const result = (all ? rows : affected).filter(row => !match ||
    [title(row), tr(row.state), row.text, ...row.links.map(l => l.field)].join(' ').toLowerCase().includes(match));
  // Bound the number of nodes and paths rendered even on long reports.
  const visible = result.slice(offset, offset + 2);
  const grouped = new Map<string, JudgmentLink[]>();
  for (const link of visible.flatMap(r => r.links)) {
    const key = link.role + '/' + link.field;
    const group = grouped.get(key) ?? [];
    if (!group.some(l => l.id === link.id)) group.push(link);
    grouped.set(key, group);
  }
  const groups = [...grouped.values()];
  const shown = groups.slice(sourcePage, sourcePage + 2);
  const [selected, pick] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('trail.graph.selection') ?? 'null');
      return saved?.report === report.id && typeof saved.node === 'string' ? saved.node : '';
    } catch { return ''; }
  });
  const choices = shown.flat();
  const source = choices.find(l => l.id === selected);
  const row = visible.find(r => r.key === selected || r.key + '/next' === selected || r.links.some(l => l.id === source?.id)) ?? visible[0];
  function choose(id: string) {
    pick(id); show(''); ask('');
    rememberGraphNode(report.id, id);
  }
  useEffect(() => {
    if (!selected) return;
    const index = rows.findIndex(r => r.key === selected || r.key + '/next' === selected || r.links.some(l => l.id === selected));
    if (index < 0) return;
    const target = rows[index]!;
    const page = target.changed ? affected.indexOf(target) : index;
    if (!target.changed) expand(true);
    move(page - page % 2);
    const candidates = (target.changed ? affected : rows).slice(page - page % 2, page - page % 2 + 2);
    const fields = [...new Set(candidates.flatMap(r => r.links.map(l => l.role + '/' + l.field)))];
    const linked = target.links.find(l => l.id === selected);
    if (linked) turn(Math.floor(fields.indexOf(linked.role + '/' + linked.field) / 2) * 2);
  }, [report.id]);
  const view = useRef<HTMLDivElement>(null);
  const [width, measure] = useState(1210);
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => { if (e) measure(e.contentRect.width); });
    observer.observe(view.current!);
    return () => observer.disconnect();
  }, []);
  const ratio = zoom ?? Math.min(1, Math.max(.78, width / 1210));
  const clear = (page = 0) => { move(page); turn(0); choose(''); };
  const open = (mode?: 'probe' | 'lookup') => {
    select(report.symbol, 'research', report.id);
    if (mode) {
      setVisible(true);
      setDetail({ reportId: report.id, ...(mode === 'probe' ? { probe: 'compare' as const } : { lookup: true }) });
    }
  };
  const context = source?.field ?? (row ? title(row) : '');
  function explain() {
    if (!row) return;
    const related = source ? visible.filter(r => r.links.some(l => l.id === source.id)) : [row];
    const links = source ? [source] : row.links;
    const q = question.trim();
    const details = links.map(l => [tr(l.role), l.field, l.value, l.unit, l.period, l.page && 'p.' + l.page, l.claim, tr(l.role + 'Why')].filter(Boolean).join(' '));
    if (/下一步|缺|补查|还需|next|gap/i.test(q)) show(related.map(action).join(' · '));
    else if (/原文|依据|证据|来源|source|evidence/i.test(q)) show(details.join(' · ') || tr('noref'));
    else if (!q || /判断|为什么|为何|作用|影响|关系|关联|反证|变化|why|change|relat/i.test(q))
      show([...related.map(r => title(r) + ' · ' + judgmentText(r, tr)), ...details].join(' · '));
    else show(tr('local'));
  }
  const controls = <>
    <select aria-label={tr('versions')} data-testid="graph-version" value={report.id}
      onChange={e => select(report.symbol, 'graph', e.target.value)}>
      {versions.map((id, i) => <option key={id} value={id}>v{versions.length - i} · {id.slice(-6)}</option>)}
    </select>
    <button aria-label={tr('report')} title={tr('report')} data-testid="graph-report" onClick={() => open()}><FileText size={16}/><span>{tr('report')}</span></button>
    {report.retrieval && <button aria-label={tr('path')} title={tr('path')} data-testid="graph-path" onClick={() => open('lookup')}><Waypoints size={16}/><span>{tr('path')}</span></button>}
    {report.probeReview && <button aria-label={tr('probe')} title={tr('probe')} data-testid="graph-probe" onClick={() => open('probe')}><GitCompare size={16}/><span>{tr('probe')}</span></button>}
    <button aria-label={tr('filter')} title={tr('filter')} data-testid="graph-filter" onClick={() => { toggle(!filter); search(''); clear(); }} aria-pressed={filter}><SlidersHorizontal size={16}/><span>{tr('filter')}</span></button>
  </>;
  function pager(start: number, count: number, go: (n: number) => void) {
    return count > 2 && <span className="jg-pager">
      <button aria-label={tr('prev')} disabled={!start} onClick={() => go(start-2)}><ChevronLeft size={15}/></button>
      {start/2+1} / {Math.ceil(count/2)}
      <button aria-label={tr('forward')} disabled={start+2 >= count} onClick={() => go(start+2)}><ChevronRight size={15}/></button>
    </span>;
  }
  return <section className={full ? 'jg-stage jg-full' : 'jg-stage'} onKeyDown={e => { if (e.key === 'Escape') maximize(false); }}>
    {toolbar && !full ? createPortal(<div className="jg-tools">{controls}</div>, toolbar) : <div className="jg-tools">{controls}</div>}
    <header>
      <h2><Sparkle className="td-gem" size={30}/>{tr('title')}</h2>
      <div className="jg-switch">{[false,true].map(v => <button key={String(v)} aria-pressed={all === v}
        data-testid={v ? 'graph-all' : 'graph-impact'} onClick={() => { expand(v); clear(); }}>{tr(v ? 'all' : 'impact')}</button>)}</div>
    </header>
    <div className="jg-meta">
      {report.symbol}<span>{new Date(report.generatedAt).toLocaleDateString(i18n.language)}</span>
      <button data-testid="graph-summary" onClick={() => read(true)}>{tr('summary')}</button>
      <b>{t('judgment.changed', { count: affected.length })}</b>
      {prior && <button data-testid="graph-review" onClick={() => review({ symbol: report.symbol, reportId: report.id, key: row?.key })}>
        {t('navigation.reviews')} · {reviews}</button>}
      {rows.some(r => r.topic || r.key === 'field:合同负债') && <button className="td-link" data-testid="graph-track"
        onClick={() => track({ symbol: report.symbol, reportId: report.id, key: row?.key })}>{t('tracking.title')}</button>}
      {event && <button data-testid="graph-notice" onClick={() => track({ symbol: report.symbol, reportId: report.id, eventId: event.id })}>
        {t('tracking.notice')} · {reviews}</button>}
      {now.blocked && <span role="alert">{tr('unavailable')}</span>}
      <button style={{ marginLeft: 'auto' }} data-testid="graph-fit" onClick={() => scale(Math.min(1,width/1210))}><Scan size={16}/>{tr('fit')}</button>
    </div>
    {filter && <input className="jg-filter" autoFocus value={query} placeholder={tr('filter')} aria-label={tr('filter')}
      onChange={e => { search(e.target.value); clear(); }} />}
    <div className="jg-view" ref={view}>
      {!visible.length ? <div className="ws-filter" data-testid="graph-no-results">
        <Waypoints size={26}/>
        <p role="status">{match ? tr('empty') : t(rows.length ? 'workspaceStart.noChanges' : 'workspaceStart.noJudgments')}</p>
        {rows.length > 0 ? <button className="td-outline" onClick={() => { search(''); expand(true); clear(); }}>
          {t(match ? 'workspaceStart.reset' : 'workspaceStart.showAll')}
        </button> : <button className="td-outline" onClick={() => open()}><FileText size={16}/>{tr('report')}</button>}
      </div> : <div style={{ width: 1210 * ratio, height: (visible.length === 1 && shown.length < 2 ? 352 : 548) * ratio, margin: 'auto' }}>
        <div className="jg-board" style={{ transform: 'scale(' + ratio + ')' }}>
          <div className="jg-cols"><b>01</b>{tr('source')}{pager(sourcePage, groups.length, p => { turn(p); choose(''); })}</div>
          <div className="jg-cols" style={{ left: 475 }}><b>02</b>{tr('middle')}{pager(offset,result.length,clear)}</div>
          <div className="jg-cols" style={{ left: 942 }}><b>03</b>{tr('next')}</div>
          <svg aria-hidden="true" className="jg-lines" width={1210} height={470}>
            {visible.map((item, j) => {
              const y = 134 + j * 205;
              const missing = item.topic === 'terms';
              return <g key={item.key}>
                {shown.map((group,i) => {
                  if (!group.some(l => item.links.some(link => link.id === l.id))) return null;
                  const from = 135 + i * 221 + j * 14 - 7;
                  const to = y + i * 16 - 8;
                  const highlight = group.includes(source!) || row === item && !source;
                  return <g key={i} opacity={highlight ? 1 : .48}>
                    <path d={'M316 '+from+' C393 '+from+' 400 '+to+' 475 '+to} />
                    <circle cx="316" cy={from} r="4"/><circle cx="475" cy={to} r="4"/>
                  </g>;
                })}
                <g className={missing ? 'jg-wait' : ''}><path d={'M787 '+y+' H942'} />
                  <circle cx="787" cy={y} r="4"/><circle cx="942" cy={y} r="4"/></g>
              </g>;
            })}
          </svg>
          {!shown.length && <div className="jg-empty">
            <p>{tr('noref')}</p><button className="td-link" onClick={() => open()}>{tr('report')}<ArrowUpRight size={14}/></button>
          </div>}
          {shown.map((g,i) => {
            const l = g.find(f => f.id === selected) ?? g[0]!;
            return <article key={l.id} className="jg-card jg-source" style={{ top: 62+i*221 }} data-active={source === l}>
              <button className="jg-click" data-testid="graph-source" aria-pressed={source === l} onClick={() => choose(l.id)}>
                <small><b>{sourcePage+i+1}</b>{tr(l.role)} {l.page && ' · p.'+l.page}</small>
                <strong>{l.field}</strong>
                {l.value ? <em>{l.value} <span>{l.unit}</span></em> : <span>{l.claim || tr('clauseWhy')}</span>}
              </button>
              <div>{g.length > 1 ? <select aria-label={tr('facts')} value={l.id} onChange={e => choose(e.target.value)}>
                {g.map(v => <option key={v.id} value={v.id}>{v.period} · p.{v.page}</option>)}
              </select> : <small>{l.period}</small>}
              {l.ref && <button className="td-link" data-testid="graph-original" onClick={() => { choose(l.id); inspect(l); }}>{tr('go')}<ArrowUpRight size={14}/></button>}</div>
            </article>;
          })}
          {visible.map((item,j) => {
            const top = 69 + j*205;
            return <React.Fragment key={item.key}>
              <article className="jg-card jg-decision" data-active={row === item && !source} style={{ top }}>
                <button className="jg-click" data-testid="graph-node" data-key={item.key} aria-pressed={selected === item.key} onClick={() => choose(item.key)}>
                  <strong>{item.topic === 'terms' ? <Store size={17}/> : <TextQuote size={17}/>}<span>{title(item)}</span><small>{tr(item.state)}</small></strong>
                  <span>{judgmentText(item,tr)}</span>
                </button>
                <button className="td-link" onClick={() => { choose(item.key); show([item.previous && tr('old')+' · '+judgmentText(item.previous,tr),
                  judgmentText(item,tr), ...item.links.map(l => tr(l.role)+' · '+l.field)].filter(Boolean).join(' / ')); }}>{tr('full')}<ChevronRight size={15}/></button>
              </article>
              <span className="jg-reason" style={{ top: top+86 }}>{tr(!item.topic ? 'check' : item.topic === 'terms' ? 'policy' : 'gap')}</span>
              <article className="jg-card jg-action" style={{ top }}>
                <button className="jg-click" onClick={() => choose(item.key + '/next')}>
                  <strong><Search size={18}/>{tr(!item.topic ? 'lookup' : item.topic === 'terms' ? 'followTerms' : 'followDemand')}</strong>
                  <span>{action(item)}</span>
                </button>
                <button className="td-link" data-testid="graph-supplement" onClick={() => {
                  if (!supplement(report.symbol, action(item))) show(tr('draft'));
                }}>{tr('action')}<ChevronRight size={14}/></button>
              </article>
            </React.Fragment>;
          })}
          {!all && rows.length > affected.length && <button className="jg-more" data-testid="graph-more"
            style={{ top: visible.length === 1 && shown.length < 2 ? 286 : 472 }}
            onClick={() => { expand(true);clear(); }}><Plus size={15}/>{t('judgment.more', { count: rows.length - affected.length })}</button>}
        </div>
      </div>}
    </div>
    {row && <form className="jg-dock" onSubmit={e => { e.preventDefault(); explain(); }}>
      {answer && <div role="status" data-testid="graph-answer">{answer}<button type="button" aria-label={tr('back')} onClick={() => show('')}><X size={16}/></button></div>}
      <label><Sparkle size={22} className="td-gem"/><b data-testid="graph-context">@ {context}</b>
        <input value={question} data-testid="graph-ask" onChange={e => ask(e.target.value)} placeholder={tr('why')} aria-label={tr('choose')}/>
        <button aria-label={tr('send')}><ArrowUp size={18}/></button>
      </label>
    </form>}
    <footer><span>{tr('choose')}</span><span>{affected.length ? tr('hint') : tr('same')}</span>
      <div><button aria-label={tr('out')} disabled={ratio <= .42} onClick={() => scale(Math.max(.4, ratio-.1))}><Minus size={17}/></button>
        <button aria-label={tr('reset')} onClick={() => scale(1)}>{Math.round(ratio*100)}%</button>
        <button data-testid="graph-zoom" aria-label={tr('in')} disabled={ratio >= 1.49} onClick={() => scale(ratio+.1)}><Plus size={17}/></button>
        <button aria-pressed={full} aria-label={tr('maximize')} onClick={() => maximize(!full)}><Maximize size={17}/></button></div>
    </footer>
    {file?.ref && <Dialog open className="ta-dialog" onClose={() => inspect(undefined)}>
      <FilingViewer {...file.ref} inspect symbol={report.symbol} cutoffMs={report.plan?.cutoffMs ?? report.generatedAt} close={() => inspect(undefined)} />
    </Dialog>}
    {summary && <Dialog open onClose={() => read(false)}><div className="td-content"><p>{report.summary}</p>
      <button data-testid="graph-close-summary" className="td-link" onClick={() => read(false)}>{tr('back')}</button></div></Dialog>}
  </section>;
}
