import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CheckedClaim, ReportChecks } from '@finagent/core';

type Trend = NonNullable<ReportChecks['trend']>;
const percent = (point: CheckedClaim) => (Number(point.expected) > 0 ? '+' : '') + point.expected + '%';
const quarter = (date: string) => date.slice(2, 4) + 'Q' + Number(date.slice(5, 7)) / 3;

// Include the zero baseline and use the same vertical scale for both series.
function scale(points: CheckedClaim[]) {
  const values = [0, ...points.map(p => Number(p.expected))];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const interval = (max - min || 4) / 4;
  const base = 10 ** Math.floor(Math.log10(interval));
  const step = [1, 2, 2.5, 5, 10].find(n => n * base >= interval)! * base;
  const high = Math.ceil(max / step) || (min === 0 ? 1 : 0);
  const low = Math.floor(min / step) || (max === 0 ? -1 : 0);
  const y = (value: number) => (high - value / step) * 100 / (high - low);
  return { y, ticks: Array.from({ length: high - low + 1 }, (_, i) => Number(((high - i) * step).toPrecision(4))) };
}

export function StatementTrend({ trend, selected, select, close }: {
  trend: Trend; selected?: string; select: (id: string) => void; close: () => void;
}) {
  const { t, i18n } = useTranslation();
  const fields = Array.from(new Set(trend.points.map(p => p.field)));
  const first = fields.indexOf('ContractLiabilities');
  if (first > 0) fields.unshift(...fields.splice(first, 1));
  const [range, setRange] = useState(6);
  const [pair, setPair] = useState(fields.slice(0, 2));
  const periods = trend.periods.slice(-range);
  const visible = trend.points.filter(p => pair.includes(p.field) && periods.includes(p.sources[0].period));
  const { y, ticks } = scale(visible);
  const x = (index: number) => index * 100 / (periods.length - 1);
  const series = pair.map(field => periods.map(period => visible.find(p =>
    p.field === field && p.sources[0].period === period)));
  const label = (field: string) => field === 'CashReceivedFromSales'
    ? t('security.tushare.salesReceipts') : t('security.tushare.metrics.' + field);
  const title = pair.map(label).join(i18n.language.startsWith('zh') ? '与' : ' & ');
  const gap = visible.length !== periods.length * pair.length;
  function resetPanel() {
    if (trend.points.some(p => p.id === selected)) close();
  }
  return <section className="tv-trend" data-testid="statement-trend">
    <header>
      <h2>{title}<span>{t('security.tushare.yoy')}</span></h2>
      {pair.map((field, i) => <label key={field} data-series={i}>
        {fields.length <= 2 ? label(field) :
          <select value={field} aria-label={label(field)} onChange={event => {
            resetPanel();
            setPair(pair.map((item, j) => i === j ? event.target.value : item));
          }}>
            {fields.map(item => <option key={item} value={item} disabled={pair[1 - i] === item}>{label(item)}</option>)}
          </select>}
      </label>)}
      <select data-testid="trend-range" value={range} aria-label={t('security.tushare.yoy')}
        onChange={event => { resetPanel(); setRange(Number(event.target.value)); }}>
        {[4, 6, 8].map(count => <option key={count} value={count}>{t('security.tushare.quarters', { count })}</option>)}
      </select>
    </header>
    <div className="tv-plot">
      {ticks.map(tick => <div key={tick} className="tv-tick" data-zero={tick === 0} style={{ top: y(tick) + '%' }}>
        <span>{tick}%</span>
      </div>)}
      {periods.map((p, j) => <span className="tv-quarter" key={p} style={{ left: x(j) + '%' }}>{quarter(p)}</span>)}
      {series.map((row, i) => <div key={pair[i]} data-series={i}>
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
          {row.map((point, j) => {
            const prev = row[j - 1];
            if (!point || !prev) return null;
            const segment = 'M' + x(j - 1) + ' ' + y(Number(prev.expected)) + 'L' + x(j) + ' ' + y(Number(point.expected));
            return <g key={point.id}>
              {i === 0 && <path d={segment + 'V100H' + x(j - 1) + 'Z'} fill="currentColor" opacity=".075" />}
              <path d={segment} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth="2.4" />
            </g>;
          })}
        </svg>
        {row.map((point, j) => {
          if (!point) return null;
          const other = series[1 - i]?.[j];
          const top = y(Number(point.expected));
          const distance = other && top - y(Number(other.expected));
          const near = distance != null && Math.abs(distance) < 14;
          const end = j === periods.length - 1;
          const caption = [label(point.field), point.sources[0].period, percent(point)].join(' · ');
          return <button key={point.id} type="button" data-testid="trend-point" data-id={point.id}
            aria-pressed={selected === point.id} aria-label={caption} data-end={end}
            data-offset={near ? (distance < 0 || (!distance && !i) ? 'up' : 'down') : undefined}
            style={{ left: x(j) + '%', top: top + '%' }} onClick={() => select(point.id)}
            onKeyDown={event => {
              const dir = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
              if (!dir) return;
              event.preventDefault();
              const next = dir === 1 ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
              if (next instanceof HTMLButtonElement) next.focus();
            }}>
            {end && <strong>{percent(point)}</strong>}
            <span role="tooltip" data-align={j === 0 ? 'start' : end ? 'end' : undefined}>
              {quarter(point.sources[0].period)} · {label(point.field)} {percent(point)}
            </span>
          </button>;
        })}
      </div>)}
    </div>
    <small>{gap ? t('security.tushare.trendGap') : t('security.tushare.trendHint')}</small>
  </section>;
}
