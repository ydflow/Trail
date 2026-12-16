import React from 'react';

export function Sparkline({ closes }: { closes?: number[] }) {
  if (!closes || closes.length < 2) return null;
  const low = Math.min(...closes);
  const range = Math.max(...closes) - low;
  const points = closes.map((close, i) =>
    [i * 160 / (closes.length - 1), range ? 56 - 52 * (close - low) / range : 30].join(','));
  return <svg className="td-spark" viewBox="0 0 160 60" fill="none" aria-hidden="true" preserveAspectRatio="none">
    <polygon points={'0,60 ' + points.join(' ') + ' 160,60'} fill="currentColor" opacity=".05" />
    <polyline points={points.join(' ')} stroke="currentColor" strokeLinejoin="round" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
  </svg>;
}
