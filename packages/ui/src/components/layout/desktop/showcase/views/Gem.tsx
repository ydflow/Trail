import React from 'react';


export function Gem({ size }: { size: number }) {
  const id = React.useId();
  return <>
    <svg className="gem" width={size} height={size} viewBox="0 0 100 100">
      <defs>
        <linearGradient id={id + '0'} x1="0" x2="1" y1="0.35" y2="0.55">
          <stop offset="0" stopColor="#6022d4" />
          <stop offset=".54" stopColor="#9960ff" />
          <stop offset="1" stopColor="#f1deff" />
        </linearGradient>
        <linearGradient id={id + '1'} x1="0.3" x2="0.7" y1="0" y2="1">
          <stop offset="0" stopColor="#7430dc" />
          <stop offset=".54" stopColor="#ee9ae7" />
          <stop offset="1" stopColor="#fff2f7" />
        </linearGradient>
        <linearGradient id={id + '2'} x1="1" x2="0" y1="0.65" y2="0.45">
          <stop offset="0" stopColor="#ed73af" />
          <stop offset=".54" stopColor="#ffb575" />
          <stop offset="1" stopColor="#ffefd9" />
        </linearGradient>
        <linearGradient id={id + '3'} x1="0.7" x2="0.3" y1="1" y2="0">
          <stop offset="0" stopColor="#6421d1" />
          <stop offset=".54" stopColor="#ae56ec" />
          <stop offset="1" stopColor="#fddfff" />
        </linearGradient>
      </defs>
      <g transform="rotate(10 49 51)">
        <path fill={'url(#' + id + '0)'} d="M4 51 Q44 44 49 6 L49 51Z" />
        <path fill={'url(#' + id + '1)'} d="M49 6 Q55 44 94 51 L49 51Z" />
        <path fill={'url(#' + id + '2)'} d="M94 51 Q55 58 49 96 L49 51Z" />
        <path fill={'url(#' + id + '3)'} d="M49 96 Q42 58 4 51 L49 51Z" />
      </g>
      <path fill="#cb7ae9" d="M88 1 Q89 12 100 13 Q89 14 88 25 Q87 14 76 13Q87 12 88 1Z" />
    </svg>
  </>;
}
