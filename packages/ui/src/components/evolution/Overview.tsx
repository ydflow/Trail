import React from 'react';
import { useTranslation } from 'react-i18next';
import { Coins, Info, LockKeyhole, ScanSearch, ShieldCheck } from 'lucide-react';
import type { LabCandidate, LabReason, LabRun } from '@finagent/core';
import { pct } from './Details';

export function bestMeasured(rows: LabCandidate[]) {
  return rows.filter(c => c.metrics && ['baseline', 'flat', 'regression', 'dominated', 'selected'].includes(c.reason))
    .sort((a,b) => b.metrics!.recalled - a.metrics!.recalled || b.metrics!.correct - a.metrics!.correct ||
      a.metrics!.average - b.metrics!.average)[0];
}
export function Overview({ run, current, inspect }: {
  run: LabRun; current: LabCandidate; inspect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [base, ...rows] = run.candidates;
  const m = current.metrics;
  const b = base.metrics;
  const diff = (value: number) => value === 0 ? t('lab.same') :
    t('lab.delta', { n: (value > 0 ? '+' : '') + value.toFixed(1) });
  const checked = run.candidates.filter(c => c.metrics);
  const leaks = checked.reduce((n,c) => n + c.metrics!.leaks, 0) + rows.filter(c => c.reason === 'leak' && !c.metrics).length;
  const generations = [...new Set(rows.map(r => r.generation))];
  const points = [base, ...generations.map(n => bestMeasured(rows.filter(c => c.generation === n)))];
  const x = (i: number) => 70 + 566 * i / Math.max(1, points.length - 1);
  const y = (c: LabCandidate) => 179 - 145 * c.metrics!.recalled / c.metrics!.required;
  const positions = points.flatMap((c, i) => c?.metrics ? [x(i) + ',' + y(c)] : []);
  const paths = positions.join(' ');
  const groups: LabReason[][] = [['duplicate', 'invalid', 'leak', 'inactive', 'complexity'], ['budget'], ['unstable','regression','flat'], ['dominated']];
  let survivors = rows.filter(c => c.reason !== 'pending').length;
  return <>
    {m && b && <section className="el-box el-stats" data-testid="lab-metrics">
      <div><span><ScanSearch size={16}/>{t('trial.recalled')}</span>
        <strong>{pct(m.recalled, m.required)}</strong><small>{diff(100 * (m.recalled - b.recalled) / m.required)}</small>
        <p>{m.recalled} / {m.required}　{t('trial.required', { n: m.required })}</p></div>
      <div><span><ShieldCheck size={16}/>{t('trial.retained')}</span>
        <strong>{pct(m.retained, m.anchors)}</strong><small>{diff(100 * (m.retained - b.retained) / m.anchors)}</small>
        <p>{m.retained} / {m.anchors}　{t('trial.anchors', { n: m.anchors })}</p></div>
      <div><span><Coins size={16}/>{t('lab.cost')}</span><strong>{m.average.toFixed(2)}</strong>
        <small>{b.average === m.average ? t('lab.same') : (m.average - b.average).toFixed(2)}</small>
        <p>{t('lab.limit', { n: run.manifest.limits.average })} · {t('lab.baseline')} {b.average.toFixed(2)}</p></div>
      <div><span><LockKeyhole size={16}/>{t('lab.violations')}</span>
        <strong style={{ color: leaks ? 'var(--td-blocked)' : 'var(--td-green)' }}>{leaks}</strong>
        <small>{!leaks && t('lab.noLeak')}</small>
        <p>{t('lab.audited', { n: checked.reduce((n,c) => n + c.traces.length, 0) })}</p></div>
    </section>}
    <div className="el-pair">
      <section className="el-box el-trend"><header><h3>{t('lab.trend')}</h3>
        <span className="el-legend">{t('trial.candidate')}</span><span className="el-legend">{t('lab.baseline')}</span></header>
        {b && <svg viewBox="0 0 702 224" role="group" aria-label={t('lab.trend')}>
          <defs><linearGradient id="el-fill" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".17"/><stop offset="1" stopColor="currentColor" stopOpacity=".015"/>
          </linearGradient></defs>
          {[0,25,50,75,100].map(v => <g key={v}><path d={'M48 ' + (179-v*1.45) + 'H680'} stroke="var(--border)" strokeDasharray="4 4"/>
            <text x="39" y={183-v*1.45} textAnchor="end">{v}%</text></g>)}
          <polygon points={x(0)+',179 '+paths+' '+positions.at(-1)?.split(',')[0]+',179'} fill="url(#el-fill)"/>
          <path d={'M48 '+y(base)+'H680'} stroke="var(--td-amber)" strokeDasharray="6 4" strokeWidth="1.5"/>
          <polyline points={paths} stroke="currentColor" fill="none" strokeWidth="3" strokeLinejoin="round"/>
          {points.map((c,i) => c?.metrics && <g key={c.id} tabIndex={0} role="button" aria-label={c.id + ' ' + t('lab.details')}
            data-testid={'lab-point-' + i} onClick={() => inspect(c.id)} onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inspect(c.id); }
            }} transform={'translate('+x(i)+' '+y(c)+')'}>
            <circle r="13" fill="currentColor" opacity={c === current ? .16 : 0}/>
            <circle r={c === current ? 6 : 4.5} fill={c === current ? 'currentColor' : 'var(--surface)'} stroke="currentColor" strokeWidth="2"/>
            <text y={-16} className="el-value">{pct(c.metrics.recalled, c.metrics.required)}</text>
            <text y={211-y(c)}>{i ? t('lab.tick', { n: i }) : t('lab.baseline')} · {c.id}</text>
          </g>)}
        </svg>}
        <p><Info size={15}/>{t('lab.notice')}</p>
      </section>
      <section className="el-box el-gates"><header><h3>{t('lab.checks')}</h3>
        <button className="td-link" data-testid="lab-lineage" title={t('lab.candidates')} onClick={() => inspect(current.id)}>
          <small>{t('lab.count', { g: generations.length, n: rows.length })} ›</small></button></header>
        {groups.map((group, i) => {
          const out = rows.filter(r => group.includes(r.reason));
          survivors -= out.length;
          return <button data-testid={'lab-gate-' + i} key={i} onClick={() => inspect(out[0]?.id ?? current.id)}>
            <span>{i+1}</span><div><b>{t('lab.g' + (i+1))}</b>
              <p>{i === 3 ? t(survivors ? 'lab.kept' : 'lab.none', { n: survivors }) : t('lab.removed', { n: out.length })}</p>
            </div><strong>{survivors}</strong></button>;
        })}
      </section>
    </div>
  </>;
}
