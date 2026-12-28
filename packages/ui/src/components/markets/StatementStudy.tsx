import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SampleLink, StartCard } from '../layout/desktop/WorkspaceStart';
import { createPortal } from 'react-dom';
import { useAtom, useSetAtom } from 'jotai';
import { ArrowRight, ArrowUpRight, BookmarkPlus, Columns2, FileUp, History, Plus, Sparkle, X } from 'lucide-react';
import { classify, isMainlandStockSymbol, parseCriteria, studyFields, type Criterion, type StudyRow } from '@finagent/core';
import { desktopPageAtom, selectDesktopSymbolAtom } from '../../atoms';
import { compareSymbolsAtom, withComparisonSymbols } from '../../atoms/compareAtoms';
import { useFinagentClient } from '../../client';
import { DiscoverView } from '../discover/DiscoverView';
import { FilingManager } from '../filings/FilingManager';
import { MarketSide, type MarketProps, useMarketText } from './MarketSide';
import { end, rate, Scatter, shortPeriod, spread } from './StudyCharts';
import { historyAtom, periods, prepend, screenAtom, screensAtom, shanghaiDay, validStudyCutoff, type Screen } from './studyState';

export function useStudy(symbols: string[], period:string, cutoff:string) {
  const { filings } = useFinagentClient();
  const [revision, reload] = useState(0);
  const key = JSON.stringify([symbols,period,cutoff,revision]);
  const [result, set] = useState<{ key:string; rows?:StudyRow[]; cutoffMs: number }>();
  const valid = !!symbols.length && symbols.length<=50 && validStudyCutoff(period,cutoff);
  useEffect(() => {
    if (!valid) return;
    let disposed = false;
    const cutoffMs = cutoff === shanghaiDay() ? 'now' : Date.parse(cutoff+'T23:59:59.999+08:00');
    async function load() {
      const r = await filings?.study?.({symbols,period,cutoffMs}).catch(() => null);
      const rows = r?.ok ? r.data : undefined;
      const snapshot = cutoffMs === 'now' ? rows?.[0]?.cutoffMs ?? Date.now() : cutoffMs;
      if (!disposed) set({key, rows, cutoffMs: snapshot});
    }
    void load();
    return () => { disposed = true; };
  },[key,valid,filings]);
  const current = valid && result?.key === key ? result : undefined;
  return { rows: current?.rows ?? [], cutoffMs: current?.cutoffMs, filings, refresh: () => reload(n=>n+1),
    issue: !valid ? 'none' : !current ? 'loading' : !current.rows ? 'unavailable' : '' };
}

export function StudyDates({ value, change }: { value: Screen; change: (v:Partial<Screen>)=>void }) {
  const tr = useMarketText();
  return <><select data-testid="study-period" aria-label={tr('type')} value={value.period} onChange={e=>change({period:e.target.value})}>
    {periods().map(date=><option key={date} value={date}>{date.slice(0,4)} {shortPeriod(date).slice(2)}</option>)}</select>
    <input type="date" data-testid="study-cutoff" min={value.period} max={shanghaiDay()} value={value.cutoff}
      aria-label={tr('cutoff')} title={tr('cutoff')} onChange={e=>change({cutoff:e.target.value})}/></>;
}

function Limit({ rule, update }: { rule: Criterion; update: (v:number)=>void }) {
  const tr = useMarketText();
  // Preserve incomplete numbers while typing. Parsed or restored limits must
  // appear in the same render as the filtered rows, without a stale frame.
  const [draft, edit] = useState<string>();
  return <input aria-label={tr(rule.key)} data-testid="study-limit" type="number" step="any" value={draft??String(rule.limit)}
    onBlur={()=>edit(undefined)} onChange={e=>{
      edit(e.target.value);
      if (Number.isFinite(e.target.valueAsNumber)) update(e.target.valueAsNumber);
    }}/>;
}

export function StatementStudy({ toolbar, aside, watchlist, names }: MarketProps) {
  const tr = useMarketText();
  const { t } = useTranslation();
  const [value, update] = useAtom(screenAtom);
  const [history, record] = useAtom(historyAtom);
  const [saved, save] = useAtom(screensAtom);
  const [mode, show] = useState('');
  const [selected, choose] = useState<string[]>([]);
  const describe = (c: Criterion) => tr(c.key)+' '+c.op+' '+c.limit+'%';
  const formatRules = (rules: Criterion[]) => rules.map(describe).join(', ');
  // Older screens may pair a manually edited rule with the original query.
  function queryFor(screen: Screen) {
    const query = screen.query || tr('query');
    const parsed = parseCriteria(query);
    return parsed.length === screen.rules.length && parsed.every(({key, op, limit}, i) => {
      const rule = screen.rules[i];
      return key === rule.key && op === rule.op && limit === rule.limit;
    }) ? query : formatRules(screen.rules);
  }
  const [draft, edit] = useState(() => queryFor(value));
  const [invalid, warn] = useState(false);
  const [changed, dirty] = useState(false);
  const [more, expand] = useState(false);
  const setCompanies = useSetAtom(compareSymbolsAtom);
  const navigate = useSetAtom(desktopPageAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const symbols = watchlist.filter(s=>isMainlandStockSymbol(s) && (value.scope==='all'||s.endsWith(value.scope)));
  const { rows, filings, refresh, issue } = useStudy(symbols,value.period,value.cutoff);
  const rules = value.rules;
  const split = (kind:string) => rows.filter(r=> classify(end(r),rules)===kind);
  const matched = split('match'), others = split('other'), missing = split('missing');
  const picked = selected.filter(s=>matched.some(row=>row.symbol===s));
  const toggle = (s:string) => choose(withComparisonSymbols(picked,s,!picked.includes(s)));
  const change = (v:Partial<Screen>) => {
    choose([]); update({...value,...v}); show(''); warn(false);
  };
  function parse() {
    // An unchanged draft already represents the active rules, including very small limits.
    if (!changed) return;
    const parsed = parseCriteria(draft);
    if (!parsed.length) { warn(true); return; }
    change({query:draft,rules:parsed}); dirty(false);
  }
  function setRules(rules:Criterion[]) {
    const query = formatRules(rules);
    edit(query);
    change({rules,query}); dirty(false);
  }
  function add() {
    const key = !rules.some(c=>c.key==='operating') ? 'operating' : studyFields.find(k=>!rules.some(r=>r.key===k));
    if (key) setRules([...rules,{key,op:'>',limit:0}]);
  }
  const blocked = !!issue && issue!=='unavailable';
  const entries = mode==='history'?history:saved;
  const config = rules.map(describe).join(' · ');
  const toolbarContent = <div className="td-run-toolbar">
    <button onClick={()=>show(mode==='history'?'':'history')} data-testid="study-history"><History size={16}/>{tr('history')}</button>
    <button disabled={changed||!!issue} className="td-outline" data-testid="study-save"
      onClick={()=>{save(prepend(saved,value));show('saved');}}><BookmarkPlus size={15}/>{tr('save')}</button>
  </div>;
  const reasons = missing.length > 0 && <div className="ws-reasons">
    <button className="td-link" data-testid="study-missing" aria-expanded={more} onClick={()=>expand(!more)}>
      {missing.length} {tr('excluded')}
    </button>
    {more && missing.map(row=><div className="mk-divider" key={row.symbol}>{names[row.symbol]||row.symbol} · {rules.map(r=>
      end(row)[r.key].issue && <small key={r.key}>{tr(r.key)} · {tr(end(row)[r.key].issue!)}　</small>)}</div>)}
  </div>;
  return <div className="mk" data-testid="discover-view">
    {toolbar && createPortal(toolbarContent,toolbar)}
    <div className="mk-tools">
      <button onClick={()=>show(mode==='saved'?'':'saved')} data-testid="study-saved">{tr('saved')} · {saved.length}</button>
      <button onClick={()=>show(mode==='legacy'?'':'legacy')} data-testid="study-legacy">{mode==='legacy'?tr('back'):tr('legacy')}</button>
      {filings && <button data-testid="study-files" onClick={()=>show('files')}><FileUp size={14}/>{tr('import')}</button>}
    </div>
    {mode==='files' && filings && <FilingManager api={filings} symbol={symbols[0]??''} refs={[]} change={()=>{}} company={false}
      close={()=>{show('');refresh();}}/>}
    {['history','saved'].includes(mode) && <section className="mk-card">
      <div className="td-row"><b>{tr(mode)}</b><button className="td-icon" aria-label={tr('clear')} onClick={()=>show('')}><X size={16}/></button></div>
      {!entries.length && tr('empty')}
      {entries.map((v,i)=><div className="td-row mk-divider" key={i}><button data-testid="study-restore" onClick={()=>{
        const query = queryFor(v);
        edit(query);change({...v,query});dirty(false);refresh();
      }}>{shortPeriod(v.period)} · {v.scope} · {v.rules.map(describe).join(' / ')} · {v.cutoff}</button>
        <button aria-label={tr('clear')} onClick={()=> (mode==='history'?record:save)(entries.filter((_,idx)=>idx!==i))}><X size={14}/></button></div>)}
    </section>}
    {mode==='legacy' ? <div className="mk-legacy"><DiscoverView/></div> : <>
    <section className="mk-card mk-query">
      <form onSubmit={e=>{e.preventDefault();parse();}} className="td-actions"><Sparkle className="td-gem" size={22}/>
        <input value={draft} data-testid="study-query" aria-label={tr('edit')} maxLength={200}
          onChange={e=>{edit(e.target.value);dirty(true);warn(false);}}/>
        <button className="td-link" data-testid="study-parse">{tr('parse')}</button></form>
      {invalid && <p role="alert">{tr('error')}</p>}
      <div className="td-actions">
        <select data-testid="study-scope" aria-label={tr('scope')} value={value.scope} onChange={e=>change({scope:e.target.value})}>
          {['all','SH','SZ'].map(k=><option key={k} value={k}>{k==='all'?tr('scope'):k} · {watchlist.filter(s=>isMainlandStockSymbol(s)&&(k==='all'||s.endsWith(k))).length}</option>)}
        </select>
        <StudyDates value={value} change={change}/>
        <div className="td-flex"/>
        <button data-testid="study-run" className="td-primary" disabled={blocked} onClick={()=>{
          if (blocked) return;
          if (changed) {
            const parsed = parseCriteria(draft);
            parse(); if (!parsed.length) return;
            record(prepend(history,{...value,query:draft,rules:parsed}));
          } else record(prepend(history,value));
          show(''); refresh();
        }}>{tr(issue==='unavailable'?'retry':'filter')} <ArrowRight size={16}/></button>
      </div>
      <div className="td-actions">{rules.map((c,i)=>{
        const patch = (next:Partial<Criterion>) => setRules(rules.map((item,j)=>i===j?{...item,...next}:item));
        return <div key={c.key} className="mk-criterion">
          <select aria-label={tr('edit')} value={c.key} onChange={e=>patch({key:e.target.value as Criterion['key']})}>
            {studyFields.map(key=><option key={key} value={key} disabled={rules.some(r=>r.key===key&&key!==c.key)}>{tr(key)}</option>)}</select>
          <select aria-label={tr(c.key)} value={c.op} onChange={e=>patch({op:e.target.value as Criterion['op']})}>
            <option>{'<'}</option><option>{'>'}</option></select>
          <Limit rule={c} update={limit=>patch({limit})}/>%
          {rules.length>1 && <button aria-label={tr('clear')} onClick={()=>setRules(rules.filter(r=>r!==c))}><X size={13}/></button>}
        </div>;
      })}
        {rules.length<studyFields.length && <button aria-label={tr('add')} onClick={add}><Plus size={16}/></button>}
      </div>
    </section>
    {issue ? <div className="td-actions" role="status">{tr(issue)}
      {issue === 'unavailable' && <button className="td-outline" onClick={refresh}>{tr('retry')}</button>}
    </div> : !matched.length && !others.length ?
      <StartCard kind="discover" footer={reasons}>
        {filings && <button className="td-primary" data-testid="study-import" onClick={()=>show('files')}>
          <FileUp size={16}/>{t('workspaceStart.missingFiles')}
        </button>}
        <SampleLink/>
      </StartCard> : <>
      <section className="mk-card">
        <div className="td-row"><h2>{matched.length} {tr('matches')}</h2>
          <small>● {tr('other')} {others.length}</small></div>
        {reasons}
        <Scatter rows={[...matched,...others]} names={names} rules={rules} selected={picked} toggle={toggle}/>
        {!matched.length && <p role="status">{t('workspaceStart.noMatches')}</p>}
      </section>
      {!!matched.length && <section className="mk-card">
        <div className="td-actions"><h2>{tr('results')}</h2><small>{tr('selected')} {picked.length}/4</small><div className="td-flex"/>
          <button className="td-link" onClick={()=>show(mode==='rules'?'':'rules')}>{tr('rules')}</button>
          <button className="td-primary" data-testid="study-compare" disabled={picked.length<2} onClick={()=>{
            setCompanies(picked);navigate('compare');
          }}><Columns2 size={15}/>{tr('compare')}</button></div>
        {mode==='rules' && <p>{tr('help')}</p>}
        <div className="mk-scroll"><table><thead><tr>
          <th><input aria-label={tr('selected')} type="checkbox" checked={!!picked.length&&picked.length===Math.min(4,matched.length)}
            disabled={!matched.length} onChange={e=>choose(e.target.checked?matched.slice(0,4).map(r=>r.symbol):[])}/></th>
          <th>{tr('symbol')}</th>{rules.map(r=><th key={r.key}>{tr(r.key)}</th>)}
          {rules.some(r=>r.key==='balance')&&rules.some(r=>r.key==='cash')&&<th>{tr('gap')}</th>}<th/></tr></thead>
          <tbody>{matched.map(row=><tr key={row.symbol} data-testid="study-result" data-picked={picked.includes(row.symbol)}>
            <td><input type="checkbox" aria-label={row.symbol} checked={picked.includes(row.symbol)}
              disabled={picked.length===4&&!picked.includes(row.symbol)} onChange={()=>toggle(row.symbol)}/></td>
            <td><button onClick={()=>select(row.symbol)}>{names[row.symbol]||row.symbol}</button></td>
            {rules.map(({key})=><td key={key} className={end(row)[key].rate!>0?'mk-up':end(row)[key].rate!<0?'mk-down':''}>{rate(end(row)[key].rate)}</td>)}
            {rules.some(r=>r.key==='balance')&&rules.some(r=>r.key==='cash')&&<td>{spread(end(row))} {tr('points')}</td>}
            <td><button aria-label={row.symbol} onClick={()=>select(row.symbol)}><ArrowUpRight size={15}/></button></td>
          </tr>)}</tbody></table></div>
      </section>}</>}
    <MarketSide aside={aside} collapsible={!matched.length && !others.length} key={config} context={value.period+' · '+value.cutoff+' · '+config} question={draft}
      actions={<>{rules.length<studyFields.length&&<button className="td-outline" onClick={add}>{tr(rules.some(r=>r.key==='operating')?'add':'extra')} +</button>}
        {!!missing.length && <button className="td-outline" aria-expanded={more} onClick={()=>expand(!more)}>{tr('why')} <ArrowUpRight size={15}/></button>}</>}>
      <p>{tr('help')}</p>
      <section className="mk-card"><b>{tr('rules')}</b>{rules.map(c=><div key={c.key} className="mk-divider">
        <b>{describe(c)}</b><br/><small>{tr(c.key==='balance'?'atEnd':'cumulative')}</small></div>)}</section>
      <p>{tr('source')} {value.cutoff} · {symbols.length} {tr('symbol')}</p>
      <p>{tr('summary')}</p>
    </MarketSide></>}
  </div>;
}
