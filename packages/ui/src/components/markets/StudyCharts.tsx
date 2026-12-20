import React from 'react';
import { classify, type Criterion, type StudyField, type StudyPoint, type StudyRow } from '@finagent/core';
import { useMarketText } from './MarketSide';

export const palette = ['#8554d5','#2895b6','#df9351','#51ad94'];
export const rate = (v?: number) => v == null ? '—' : (v > 0 ? '+' : '') + Number(v.toFixed(2)) + '%';
export const shortPeriod = (v: string) => v.slice(2,4)+'Q'+Number(v.slice(5,7))/3;
export const end = (row: StudyRow) => row.series[row.series.length-1];
export function spread(point: StudyPoint) {
  const x = point.balance.rate, y = point.cash.rate;
  return x == null || y == null ? '—' : Number((y-x).toFixed(2));
}

function scale(values: number[], a: number, b: number) {
  const hi = Math.max(0,...values), lo = Math.min(0,...values);
  const base = 10 ** Math.floor(Math.log10((hi-lo || 10)/4));
  const step = ([1,2,2.5,5,10].find(n => 4*n*base >= hi-lo) ?? 10)*base;
  const left = Math.floor(lo/step);
  const count = Math.max(2,Math.ceil(hi/step)-left);
  const ticks = Array.from({ length: count+1 }, (_,i) => Number(((left+i)*step).toFixed(3)));
  return { ticks, at: (v:number) => a+(b-a)*(v/step-left)/count };
}

function activate(event: React.KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  if (!event.repeat) action();
}

export function Scatter({ rows, rules, names, selected, toggle }: {
  rows: StudyRow[]; rules: Criterion[]; names: Record<string,string>; selected: string[]; toggle: (symbol:string) => void;
}) {
  const x = rules[0], y = rules[1] ?? x;
  const data = rows.map(row => ({ symbol: row.symbol, x: end(row)[x.key].rate!, y: end(row)[y.key].rate!,
    match: classify(end(row),rules) === 'match' }));
  const sx = scale([...data.map(v => v.x),x.limit],66,725);
  const sy = scale([...data.map(v => v.y),y.limit],202,18);
  const edge = (limit: number, op: string, start: number, finish: number) =>
    [Math.min(limit,op === '<' ? start : finish), Math.abs(limit-(op === '<' ? start : finish))];
  const [left,width] = edge(sx.at(x.limit),x.op,66,725);
  const [top,height] = edge(sy.at(y.limit),y.op,202,18);
  const tr = useMarketText();
  return <><div className="td-row"><small>{tr(y.key)} ↑</small><small>{tr(x.key)} →</small></div>
    <svg viewBox="0 0 790 240" className="mk-chart" aria-label={tr('results')}>
      {rules.length === 2 && <rect x={left} y={top} width={width} height={height} fill="var(--td-soft)"/>}
      {sy.ticks.map(t => <g key={t}><line x1="66" x2="725" y1={sy.at(t)} y2={sy.at(t)}/>
        <text x="56" y={sy.at(t)+4} textAnchor="end">{t}%</text></g>)}
      {sx.ticks.map(t => <g key={t}><line x1={sx.at(t)} x2={sx.at(t)} y1="18" y2="202"/>
        <text x={sx.at(t)} y="227" textAnchor="middle">{t}%</text></g>)}
      {data.map(p => <g key={p.symbol} data-testid="study-point" data-match={p.match} transform={'translate('+sx.at(p.x)+' '+sy.at(p.y)+')'}
        role={p.match ? 'button' : undefined} tabIndex={p.match ? 0 : undefined} onClick={() => p.match && toggle(p.symbol)}
        aria-pressed={p.match ? selected.includes(p.symbol) : undefined}
        onKeyDown={e => p.match && activate(e, () => toggle(p.symbol))}>
        <title>{p.symbol} · {rate(p.x)} / {rate(p.y)}</title>
        <circle r={p.match ? 7 : 5} fill={p.match ? palette[0] : 'var(--foreground-subtle)'} stroke="var(--surface)" strokeWidth="2"/>
        {p.match && data.length <= 12 && <text x={sx.at(p.x)>680?-11:11} y="-6" textAnchor={sx.at(p.x)>680?'end':'start'}
          style={{ fill:'var(--td-ink)' }}>{names[p.symbol] || p.symbol}</text>}
      </g>)}
    </svg></>;
}

export function Trend({ rows, field, choose }: {
  rows: StudyRow[]; field: StudyField; choose: (point: StudyPoint, symbol:string) => void;
}) {
  const tr = useMarketText();
  const y = scale(rows.flatMap(row => row.series.flatMap(p => p[field].rate ?? [])),142,16);
  const x = (i:number) => 48+49*i;
  return <div className="mk-card"><div className="td-row"><b>{tr(field)}</b><small>{tr(field==='balance'?'atEnd':'cumulative')}</small></div>
    <svg viewBox="0 0 370 186" className="mk-chart" aria-label={tr(field)}>
      {y.ticks.map(t => <g key={t}><line x1="48" x2="300" y1={y.at(t)} y2={y.at(t)}/>
        <text x="41" y={y.at(t)+4} textAnchor="end">{t}%</text></g>)}
      {rows[0]?.series.map((p,i) => <text key={p.period} x={x(i)} y="171" textAnchor="middle">{shortPeriod(p.period)}</text>)}
      {rows.map(({ series, symbol },index) => series.map((p,i) => {
        const v = p[field].rate, previous = series[i-1]?.[field].rate;
        if (v == null) return null;
        return <g key={symbol+p.period} data-testid="trend-point" tabIndex={0} role="button"
          onKeyDown={e => activate(e, () => choose(p,symbol))} onClick={() => choose(p,symbol)}>
          <title>{symbol} · {p.period} · {rate(v)}</title>
          {previous != null && <path d={'M'+x(i-1)+' '+y.at(previous)+' L'+x(i)+' '+y.at(v)} stroke={palette[index]} strokeWidth="2.2"/>}
          <circle cx={x(i)} cy={y.at(v)} r="3.6" stroke={palette[index]} strokeWidth="1.6" fill="var(--surface)"/>
          {i===5 && <text x="301" y={y.at(v)+4} style={{fill:palette[index]}}>{rate(v)}</text>}
        </g>;
      }))}
    </svg></div>;
}
