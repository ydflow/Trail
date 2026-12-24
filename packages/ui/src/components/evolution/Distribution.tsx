import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Info, MousePointer2 } from 'lucide-react';
import type { SearchState, TuningRound } from '@finagent/core';

export const fmt = (i: number, v: number) => i < 2 ? v.toFixed(3) : (100*v).toFixed(1)+'%';
const steps = [0, .25, .5, .75, 1];

function Plot({ x,y,round,bounds,origin }: {
  x: number; y: number; round: TuningRound; bounds: number[][]; origin: SearchState;
}) {
  const { t } = useTranslation();
  const clip = useId();
  const single = x === y;
  const pos = (i: number, v: number) => (v - bounds[i][0]) / (bounds[i][1]-bounds[i][0]);
  const label = (i: number, r: number) => fmt(i,bounds[i][0]*(1-r)+bounds[i][1]*r);
  const X = (v: number) => 72 + pos(x,v)*442;
  const Y = (v: number) => 241 - pos(y,v)*196;
  const end = round.after ?? round.before;
  // Project the two-dimensional marginal into SVG pixels (including the inverted y-axis).
  function contour(s: SearchState, initial = false) {
    const cx = X(s.mean[x]), cy = single ? 143 : Y(s.mean[y]);
    const a = 442**2*s.cov[x][x], b = -442*196*s.cov[x][y], d = 196**2*s.cov[y][y];
    const gap = Math.hypot(a-d,2*b);
    const angle = 90/Math.PI*Math.atan2(2*b,a-d);
    const rx = s.sigma*Math.sqrt((a+d+gap)/2), ry = s.sigma*Math.sqrt(Math.max(0,(a+d-gap)/2));
    const color = initial ? 'var(--foreground-subtle)' : 'var(--accent)';
    return <g stroke={color} fill={color} strokeDasharray={initial ? '5 5' : undefined}>
      {single ? <line x1={cx-s.sigma*Math.sqrt(a)} x2={cx+s.sigma*Math.sqrt(a)} y1={cy} y2={cy} strokeWidth="4"/> :
        (initial ? [1] : [1,.66,.33]).map(f => <ellipse key={f} cx={cx} cy={cy} rx={rx*f} ry={ry*f}
          fillOpacity={initial ? .04 : .075} strokeOpacity=".55" transform={'rotate('+angle+' '+cx+' '+cy+')'}/>)}
      <circle cx={cx} cy={cy} r="6" stroke="var(--surface)" strokeDasharray="none" strokeWidth="2"/>
    </g>;
  }
  return <svg className="et-plot" data-testid="tune-plot" viewBox="0 0 550 304" role="img"
    aria-label={t('tuning.a'+x)+' × '+t('tuning.a'+y)}>
    <defs><clipPath id={clip}><rect x="65" y="38" width="456" height="210"/></clipPath></defs>
    {steps.map(r => <g key={r}>
      <path d={'M'+(72+442*r)+' 45v196'+(single ? '' : 'M72 '+(241-196*r)+'h442')} stroke="var(--border)" strokeDasharray="4 4"/>
      <text x={72+442*r} y="264" textAnchor="middle">{label(x,r)}</text>
      {!single && <text x="60" y={245-196*r} textAnchor="end">{label(y,r)}</text>}
    </g>)}
    {!single && <text x="10" y="21">{t('tuning.a'+y)} ↑</text>}
    <text x="520" y="290" textAnchor="end">{t('tuning.a'+x)} →</text>
    <g clipPath={'url(#'+clip+')'}>
      {contour(origin,true)}{contour(end)}
      {round.samples.map(({values:v,recall},i) => <circle key={i} cx={X(v[x])} cy={single ? 65+i*51 : Y(v[y])}
        fill="var(--accent)" fillOpacity=".77" stroke="var(--surface)" strokeWidth="1.6" r="5.5">
        <title>{fmt(x,v[x])} / {fmt(y,v[y])} · {(recall*100).toFixed(1)}%</title></circle>)}
    </g>
    <g transform={'translate('+Math.max(90,Math.min(322,X(end.mean[x])-96))+' 1)'}>
      <rect width="192" height="32" rx="8" fill="var(--accent)"/>
      <text x="96" y="21" textAnchor="middle" style={{fill:'white'}}>{t('tuning.generation',{n:end.generation})}{' · '}
        {fmt(x,end.mean[x])}{!single && ' / '+fmt(y,end.mean[y])}</text>
    </g>
  </svg>;
}

export function Distribution({ round,bounds,origin }: { round: TuningRound; bounds: number[][]; origin: SearchState }) {
  const { t } = useTranslation();
  const [[x,y],choose] = useState([0,3]);
  const { cov,sigma } = round.after ?? round.before;
  const max = Math.max(...cov.flat().map(Math.abs));
  const labels = bounds.map((_,i) => t('tuning.a'+i));
  return <div className="et-panels">
    <section className="el-box">
      <header><h3>{t('tuning.matrix')}</h3><small>{t('tuning.scaled')}</small></header>
      <div className="et-matrix"><div/>
        {labels.map(l => <span key={l}>{l}</span>)}
        {cov.map((row,i) => <React.Fragment key={i}><span>{labels[i]}</span>
          {row.map((v,j) => {
            const percent = 6 + 84*Math.abs(v)/max;
            const active = i === x && j === y;
            return <button key={j} data-testid={'cov-'+i+'-'+j} aria-pressed={active}
              aria-label={labels[i]+' × '+labels[j]+' '+v.toFixed(4)} data-linked={active || i === y && j === x}
              style={{ background: 'color-mix(in srgb, '+(v < 0 ? '#e28b38' : '#7542c6')+' '+percent+'%,var(--surface))',
                color: percent > 56 ? 'white' : 'var(--foreground)' }}
              onClick={() => choose([i,j])}>{v.toFixed(3)}</button>;
          })}</React.Fragment>)}
        <div className="et-scale"><span>−{max.toFixed(2)}　{t('tuning.negative')}</span><span>0</span>
          <span>{t('tuning.positive')}　+{max.toFixed(2)}</span></div>
      </div>
      <footer><MousePointer2 size={15}/>{t('tuning.selected')}　<b data-testid="tune-selected">{labels[x]} × {labels[y]}</b>
        <div className="td-flex"/><strong>{cov[x][y].toFixed(4)}</strong></footer>
    </section>
    <section className="el-box">
      <header><h3>{t(x===y ? 'tuning.single':'tuning.dist')}</h3>
        <small>○ {t('tuning.initial')}　<b>● {t('tuning.samples')}</b></small></header>
      <Plot {...{ x,y,round,bounds,origin }}/>
      <footer><Info size={15}/>{t('tuning.center')}　{fmt(x,(round.after ?? round.before).mean[x])}
        {x !== y && ' / '+fmt(y,(round.after ?? round.before).mean[y])}<div className="td-flex"/>σ {sigma.toFixed(4)}</footer>
    </section>
  </div>;
}
