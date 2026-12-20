import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownWideNarrow, BookOpenText, ChevronRight, Cpu, GitBranch, Info, Plus, ScanSearch, Sparkles } from 'lucide-react';
import type { LabCandidate, LabConfig, LabRun } from '@finagent/core';

const flow = (c: LabConfig) => 'lab.f' + (Number(c.expansion) + 2 * Number(c.counter));
type Choose = (id: string) => void;
type Comparison = { run: LabRun; current: LabCandidate; select: Choose };

function Scatter({ run, current, select }: Comparison) {
  const { t } = useTranslation();
  const limit = run.manifest.limits.average;
  // Coincident observations share a marker. Cycle through them without jittering actual costs.
  const groups = new Map<string, LabCandidate[]>();
  for (const c of run.candidates) {
    const m = c.metrics;
    if (!m?.required || (!c.rank && c.reason !== 'modelOnly' && c.reason !== 'budget')) continue;
    const key = m.average + '/' + m.recalled;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  const points = [...groups.values()];
  const costs = [...points.map(g => g[0].metrics!.average), limit];
  const low = Math.floor(Math.min(...costs));
  const high = Math.ceil(Math.max(...costs));
  const x = (n: number) => 72 + (n - low) * 280 / Math.max(1, high - low);
  const y = (p: number) => 166 - 1.24 * p;
  return <section className="el-box ec-plot">
    <header><h3>{t('lab.points')}</h3></header>
    <p>{t('trial.recalled')} ↑<span>{t('lab.horizontal')}</span></p>
    {!points.length ? <p>{t('lab.remaining')}</p> :
      <svg viewBox="0 0 400 201" role="group" aria-label={t('lab.points')}>
        <rect x="46" y="29" height="149" width={x(limit)-46} fill="var(--td-soft)" rx="4"/>
        {[0,25,50,75,100].map(v => <g key={v}>
          <path d={'M46 ' + y(v) + 'H384'} stroke="var(--border)" strokeDasharray="3 4"/>
          <text x="40" y={y(v)+4} textAnchor="end">{v}%</text></g>)}
        {Array.from({ length: high-low+1 }, (_,i) => low+i).map(n =>
          <text x={x(n)} key={n} y="197" textAnchor="middle">{n}</text>)}
        <path d={'M'+x(limit)+' 20V178'} stroke="var(--td-amber)" strokeDasharray="4 3"/>
        <text x={x(limit)} y="15" textAnchor="middle" className="ec-limit">{t('lab.limit', { n: limit })}</text>
        {points.map(group => {
          const index = group.indexOf(current);
          const next = group[(index + 1) % group.length];
          const m = next.metrics!;
          const label = group.map(c => c.id).join(' / ');
          const point = index >= 0 ? current : group[0];
          return <g key={group[0].id} tabIndex={0} role="button" aria-label={label} data-testid={'combo-point-' + group[0].id}
            data-reason={point.reason} aria-pressed={index >= 0}
            transform={'translate('+x(m.average)+' '+y(100*m.recalled/m.required)+')'}
            onClick={() => select(next.id)} onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(next.id); }
            }}>
            <title>{label} · {m.recalled}/{m.required} · {m.average}</title>
            <circle r="12" fill="currentColor" opacity={index >= 0 ? .2 : 0}/>
            <circle r="6" fill="currentColor" stroke="var(--surface)" strokeWidth="2"/>
            <text y={m.recalled > m.required/2 ? 24 : -14}>{label}</text>
          </g>;
        })}
      </svg>}
  </section>;
}

function Reason({ run, current, inspect }: Omit<Comparison,'select'> & { inspect: Choose }) {
  const { t } = useTranslation();
  const limit = run.manifest.limits;
  const extra = current.reason === 'selected' && run.candidates.find(c => c.reason === 'budget' &&
    c.metrics && c.metrics.correct === current.metrics?.correct && c.metrics.average > limit.average);
  const row = extra || current;
  const m = row.metrics;
  return <section className="el-box ec-why" data-testid="combo-why">
    <header><Sparkles size={19}/><h3>{extra ? t('lab.explainer', { id: row.id, n: m?.correct }) :
      t('lab.why', { id: row.id }) + ' · ' + t('lab.'+row.reason)}</h3></header>
    <p>{row.reason === 'modelOnly' ? t('lab.isolated') :
      row.reason === 'regression' && m ? t('lab.lost', { n: m.correct, base: run.candidates[0].metrics?.correct,
        cited: m.cited + '/' + m.citations, kept: m.retained + '/' + m.anchors }) :
      row.reason === 'dominated' && m ? t('lab.noGain', { n: m.correct, cost: m.average }) :
      !m ? t('lab.noTrace') : m.average > limit.average ? t('lab.excess', {
        units: m.average, max: limit.average, quality: m.correct + '/' + m.count,
      }) : m.p95 > limit.p95 ? 'P95 ' + m.p95.toFixed(1) + ' ms > ' + limit.p95 + ' ms' :
        t('lab.learn', { a: m.recalled + '/' + m.required, b: m.retained + '/' + m.anchors,
          n: m.average, base: run.candidates[0].metrics?.average })}</p>
    <button className="td-link" data-testid="combo-process" onClick={() => inspect(row.id)}>{t('lab.process')}<ChevronRight size={15}/></button>
  </section>;
}

export function Combinations({ run, current, select, inspect }: Comparison & { inspect: Choose }) {
  const { t } = useTranslation();
  const [order, sort] = useState('order');
  const c = current.config;
  const parts = [
    { title: 'skill', Icon: BookOpenText, name: 'lab.' + c.trigger },
    { title: 'tool', Icon: ScanSearch, name: 'lab.' + c.tool },
    { title: 'flow', Icon: GitBranch, name: flow(c) },
    { title: 'ranker', Icon: Cpu, name: 'lab.' + c.ranker },
  ];
  const rows = run.candidates.slice().sort((a,b) => {
    if (order === 'price') return (a.metrics?.average ?? Infinity) - (b.metrics?.average ?? Infinity);
    if (order === 'hits') return (b.metrics?.recalled ?? -1) - (a.metrics?.recalled ?? -1);
    if (order === 'sequence') return 0;
    return (a.rank ?? Infinity) - (b.rank ?? Infinity);
  });
  return <>
    <section className="el-box ec-combo" data-testid="combo-card" data-id={current.id}>
      <header><strong>{current.id}</strong><span className="ec-status" data-reason={current.reason}>{t('lab.' + current.reason)}</span>
        <div className="td-flex"/><small>{t('lab.tick', { n: current.generation })}</small>
        <button className="td-link" data-testid="combo-traces" onClick={() => inspect(current.id)}>{t('lab.trialOpen')}<ChevronRight size={14}/></button>
      </header>
      <div>{parts.map(({ title, Icon, name }, i) => <React.Fragment key={title}>
        {i > 0 && <Plus size={15}/>}<div><Icon/><div><small>{t('lab.'+title)}</small><b>{t(name)}</b></div></div>
      </React.Fragment>)}</div>
    </section>
    <div className="el-pair ec-results">
      <section className="el-box ec-results-table">
        <header><h3>{t('lab.table')}</h3>
          <small>{t('lab.timeline', { n: rows.length, m: rows.filter(r => r.rank).length })}</small>
          <label><ArrowDownWideNarrow size={15}/><select data-testid="combo-sort" aria-label={t('lab.axis')}
            value={order} onChange={e => sort(e.target.value)}>
            {['order','price','hits','sequence'].map(key => <option key={key} value={key}>{t('lab.' + key)}</option>)}
          </select></label>
        </header>
        <div><table>
          <thead><tr>{['tuple','name','flow','match','keep','unit','result'].map(k => <th key={k}>{t('lab.' + k)}</th>)}</tr></thead>
          <tbody>{rows.map(row => {
            const m = row.metrics;
            const choose = () => m ? select(row.id) : inspect(row.id);
            return <tr key={row.id} aria-selected={row === current} data-reason={row.reason} onClick={choose}>
              <td><button data-testid={'combo-row-' + row.id} aria-pressed={row === current}
                title={row.rank ? t('lab.rank', { n: row.rank }) : t('lab.noRank')}
                onClick={e => { e.stopPropagation(); choose(); }}>{row.id}</button></td>
              <td>{t('lab.' + row.config.tool)}</td><td>{t(flow(row.config))}</td>
              <td>{m ? m.recalled + ' / ' + m.required : '—'}</td><td>{m ? m.retained + ' / ' + m.anchors : '—'}</td>
              <td>{m?.average ?? '—'}</td>
              <td><span className="ec-status" title={t('lab.' + row.reason)} data-reason={row.reason}>
                {t('lab.' + (row.reason === 'dominated' ? 'alternative' : row.reason))}</span></td>
            </tr>;
          })}</tbody>
        </table></div>
        <p><Info size={15}/>{t('lab.equal', { n: run.manifest.size })}</p>
      </section>
      <div className="ec-aside"><Scatter run={run} current={current} select={select}/><Reason run={run} current={current} inspect={inspect}/></div>
    </div>
  </>;
}
