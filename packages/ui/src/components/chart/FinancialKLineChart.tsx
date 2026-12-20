import { useEffect, useRef, useState } from 'react';
import { isMainlandStockSymbol } from '@finagent/core';
import {
  dispose,
  init,
  type Chart,
  type DeepPartial,
  type KLineData,
  type Period,
  type Styles,
} from 'klinecharts';
import type { FinancialBar } from './klineAdapter';

interface FinancialKLineChartProps {
  bars: FinancialBar[];
  symbol?: string;
  period?: string;
  showMA?: boolean;
  showEMA?: boolean;
  study?: {
    locale: string;
    selecting: boolean;
    selection?: [number,number];
    events: { index: number; label: string; number:number; open(): void }[];
    choose(range: [number,number]): void;
  };
}

const CANDLE_PANE_ID = 'candle_pane';

// Resolves a theme custom property (e.g. --positive) to a concrete color
// string the canvas can consume. Custom properties are returned verbatim by
// `getComputedStyle`, which is fine here: the finance tokens are `oklch(...)`
// values, all natively supported as canvas fill/stroke styles.
function resolveColor(el: HTMLElement, varName: string, fallback: string): string {
  const value = window.getComputedStyle(el).getPropertyValue(varName).trim();
  return value || fallback;
}

function toKLineData(bar: FinancialBar): KLineData {
  return {
    timestamp: bar.timestamp * 1000,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    ...(bar.volume !== undefined ? { volume: bar.volume } : {}),
  };
}

function toPeriod(period?: string): Period {
  switch (period) {
    case '1m':
      return { type: 'minute', span: 1 };
    case '5m':
      return { type: 'minute', span: 5 };
    case '15m':
      return { type: 'minute', span: 15 };
    case '1h':
      return { type: 'hour', span: 1 };
    case '1M':
      return { type: 'month', span: 1 };
    case '1w':
      return { type: 'week', span: 1 };
    case '1d':
    default:
      return { type: 'day', span: 1 };
  }
}

/**
 * The only component in the tree that touches klinecharts. It owns the chart
 * lifecycle (init/dispose), the data loader, indicator toggles and resize
 * handling, exposing a narrow, render-agnostic `FinancialBar[]` interface.
 */
export function FinancialKLineChart({
  bars,
  symbol,
  period,
  showMA = false,
  showEMA = false,
  study,
}: FinancialKLineChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const barsRef = useRef<FinancialBar[]>(bars);
  const maIdRef = useRef<string | null>(null);
  const emaIdRef = useRef<string | null>(null);

  const [positions, place] = useState<number[]>([]);
  const [drag, setDrag] = useState<[number,number]>();
  const analyzing = !!study;
  const locale = study?.locale;
  const minute = analyzing && period === '1m';
  const hasData = bars.length > 0;
  const mainland = isMainlandStockSymbol(symbol);

  // Initialize (or tear down) the chart whenever we enter/leave "has data".
  useEffect(() => {
    if (!hasData) return;
    const el = containerRef.current;
    if (!el) return;

    const upColor = mainland ? resolveColor(el, '--td-up', '#d65346') : resolveColor(el, '--positive', '#30d158');
    const downColor = mainland ? resolveColor(el, '--td-down', '#159277') : resolveColor(el, '--negative', '#ff453a');
    const mutedColor = resolveColor(el, '--text-muted', '#94a3b8');

    const styles: DeepPartial<Styles> = {
      grid: {
        horizontal: { color: 'rgba(148, 163, 184, 0.12)' },
        vertical: { color: 'rgba(148, 163, 184, 0.12)' },
      },
      candle: {
        ...(minute && { type: 'area' as const }),
        ...(analyzing && {priceMark:{last:{upColor,downColor,noChangeColor:mutedColor}}}),
        bar: {
          upColor,
          downColor,
          noChangeColor: upColor,
          upBorderColor: upColor,
          downBorderColor: downColor,
          noChangeBorderColor: upColor,
          upWickColor: upColor,
          downWickColor: downColor,
          noChangeWickColor: upColor,
        },
      },
      ...(analyzing && {indicator: {
        ohlc: {upColor,downColor,noChangeColor:mutedColor},
        bars: [{upColor,downColor,noChangeColor:mutedColor,style:'fill' as const}],
      }}),
      xAxis: { tickText: { color: mutedColor } },
      yAxis: { tickText: { color: mutedColor } },
    };

    const chart = init(el, { styles, ...(locale && { locale }) });
    if (!chart) return;
    if (mainland) chart.setTimezone('Asia/Shanghai');
    chartRef.current = chart;
    if (analyzing) {
      chart.setOffsetRightDistance(12);
      chart.setScrollEnabled(false);
      chart.setZoomEnabled(false);
      chart.createIndicator({ name: 'VOL', paneId: 'volume_pane', calcParams: [] });
      chart.setPaneOptions({ id:'volume_pane', height:78 });
    }

    chart.setDataLoader({
      getBars: (params) => {
        params.callback(barsRef.current.map(toKLineData), false);
      },
    });

    let frame = 0;
    function align() {
      if (!analyzing) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (chartRef.current !== chart) return;
        const points = chart!.convertToPixel(barsRef.current.map((_,dataIndex)=>({dataIndex})));
        if (Array.isArray(points)) place(points.map(p=>Number(p.x)));
      });
    }
    function resize() {
      chart!.resize();
      if (analyzing) chart!.setBarSpace(Math.max(3,(el!.clientWidth-94)/barsRef.current.length));
      align();
    }
    if (analyzing) chart.subscribeAction('onVisibleRangeChange',align);
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      cancelAnimationFrame(frame);
      if (analyzing) chart.unsubscribeAction('onVisibleRangeChange',align);
      dispose(el);
      chartRef.current = null;
      maIdRef.current = null;
      emaIdRef.current = null;
    };
  }, [hasData, mainland, analyzing, minute, locale]);

  // Push the latest symbol / period / bars into the chart and re-trigger the
  // loader so the new data is rendered.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    barsRef.current = bars;
    chart.setSymbol({
      exchange: '',
      shortName: symbol ? symbol.split('.')[0] : '',
      ticker: symbol ?? '',
    });
    chart.setPeriod(toPeriod(period));
    if (analyzing && containerRef.current) chart.setBarSpace(Math.max(3,(containerRef.current.clientWidth-94)/bars.length));
    chart.resetData();
  }, [symbol, period, bars, analyzing, locale]);

  // Toggle the built-in MA / EMA indicators in the candle pane.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (showMA && maIdRef.current === null) {
      maIdRef.current = chart.createIndicator({ name: 'MA', paneId: CANDLE_PANE_ID, ...(analyzing && {calcParams:[5,20]}) });
    } else if (!showMA && maIdRef.current !== null) {
      chart.removeIndicator({ id: maIdRef.current });
      maIdRef.current = null;
    }

    if (showEMA && emaIdRef.current === null) {
      emaIdRef.current = chart.createIndicator({ name: 'EMA', paneId: CANDLE_PANE_ID });
    } else if (!showEMA && emaIdRef.current !== null) {
      chart.removeIndicator({ id: emaIdRef.current });
      emaIdRef.current = null;
    }
  }, [showMA, showEMA, hasData, mainland, analyzing, minute, locale]);

  if (!hasData) {
    return (
      <div className="flex h-full w-full items-center justify-center text-[12.5px] text-text-muted">
        No market data
      </div>
    );
  }

  const canvas = <div ref={containerRef} data-testid="chart-canvas" className="h-full w-full" />;
  if (!study) return canvas;
  const selection = drag ?? study.selection;
  const xs = selection?.map(i=>positions[i]).filter(Number.isFinite);
  const valid = positions.length===bars.length && positions.every(Number.isFinite);
  const nearest = (x:number) => positions.reduce((best,v,i) =>
    Math.abs(v-x)<Math.abs(positions[best]-x) ? i : best,0);
  return <div className="mi-canvas">{canvas}
    {valid && xs?.length===2 && <div className="mi-brush" data-testid="interval-brush"
      style={{left: Math.min(...xs)-3,width: Math.abs(xs[0]-xs[1])+6}}/>}
    {valid && study.selecting && <div className="mi-pick" data-testid="interval-pick"
      onPointerDown={e=>{
        if (e.button!==0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const i = nearest(e.clientX-e.currentTarget.getBoundingClientRect().left);
        setDrag([i,i]);
      }}
      onPointerMove={e=>{
        if (!drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        setDrag([drag[0],nearest(e.clientX-e.currentTarget.getBoundingClientRect().left)]);
      }}
      onPointerCancel={()=>setDrag(undefined)}
      onPointerUp={e=>{
        if (!drag) return;
        const i = nearest(e.clientX-e.currentTarget.getBoundingClientRect().left);
        setDrag(undefined);
        study.choose([Math.min(i,drag[0]),Math.max(i,drag[0])]);
      }}/>}
    {valid && study.events.map(({index,label,open,number},n)=>
      <button key={n} title={label} aria-label={label} className="mi-dot" style={{left:positions[index],bottom:110+n%2*25}}
        onClick={open}>{number}</button>)}
  </div>;
}
