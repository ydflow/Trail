import type { Depth, CapitalFlow } from '@finagent/core';
import { deviation, mean, ratio, returns } from '../../series.ts';

export function microstructure(book: Depth, buyInitiated: boolean[], phase: 'CONTINUOUS' | 'CALL_AUCTION' | 'CLOSED',
  flow?: CapitalFlow) {
  const levels = [...book.bids, ...book.asks];
  if (levels.some(l => l.volume < 0 || !(l.price > 0) || !Number.isFinite(l.volume + l.price))) {
    throw new RangeError('Invalid book');
  }
  if (flow && flow.symbol !== book.symbol) throw new RangeError('Unrelated capital flow');
  const bid = book.bids.find(l => l.position === 1)?.price, ask = book.asks.find(l => l.position === 1)?.price;
  const buys = book.bids.reduce((s, l) => s + l.volume, 0), sells = book.asks.reduce((s, l) => s + l.volume, 0);
  const wallThresholdShares = buys + sells ? 3 * mean(levels.map(l => l.volume)) : undefined;
  const wallPrices = levels.filter(l => wallThresholdShares && l.volume >= wallThresholdShares).map(l => l.price);
  return {
    spreadBps: bid && ask ? (ask - bid) * 20_000 / (ask + bid) : undefined,
    depthImbalancePct: ratio((buys - sells) * 100, buys + sells),
    activeBuyPct: ratio(buyInitiated.filter(Boolean).length * 100, buyInitiated.length),
    largeNetWan: flow ? (flow.capitalIn.large - flow.capitalOut.large) / 10_000 : undefined,
    wallThresholdShares, wallPrices, quotePhase: phase,
    brokerQueueApplicable: book.symbol.endsWith('.HK'),
    caution: phase === 'CALL_AUCTION' ? 'indicative auction' : phase === 'CLOSED' ? 'last session' : undefined,
  };
}

export function premiumPct(price: number, comparable: number) {
  return price > 0 ? ratio((price - comparable) * 100, comparable) : undefined;
}

export function tracking(fund: { day: string; close: number }[], index: typeof fund) {
  const last = fund.slice(-60), bench = index.slice(-60);
  if (last.length !== 60 || bench.length !== 60 || last.some((r, i) =>
    r.day !== bench[i]!.day || (i > 0 && last[i - 1]!.day >= r.day))) return;
  const reference = returns(bench.map(r => r.close), 'simple');
  const differences = returns(last.map(r => r.close), 'simple').map((r, i) => r - reference[i]!);
  return { differences, error: deviation(differences) * Math.sqrt(252) };
}

export function etfBands(error: number, turnoverPct: number) {
  if (![error, turnoverPct].every(n => Number.isFinite(n) && n >= 0)) throw new RangeError('Invalid ETF metrics');
  return {
    tracking: error < .003 ? 'low' : error > .01 ? 'investigate' : 'intermediate',
    liquidity: turnoverPct > .5 ? 'liquid' : turnoverPct < .1 ? 'illiquid' : 'moderate',
  };
}

export function volumeTrend(volume: number[]) {
  if (volume.length < 20 || volume.slice(-20).some(x => x < 0)) return;
  const avg20 = mean(volume.slice(-20)), avg5 = mean(volume.slice(-5));
  return { avg5, avg20, relative: ratio(avg5, avg20) };
}

export function eventWindow<T>(bars: T[], index: number) {
  if (bars.length < 60 || !Number.isInteger(index) || index < 5 || index + 20 >= bars.length) return;
  return bars.slice(index - 5, index + 21);
}

export function sector(closes: number[]) {
  if (closes.length < 2 || closes.some(x => !(x > 0 && Number.isFinite(x)))) return;
  const change = (n: number) => {
    const bars = Math.min(n, closes.length);
    return { bars, limited: bars < n, value: closes.at(-1)! / closes.at(-bars)! - 1 };
  };
  const trend = closes.length < 60 ? undefined : Math.sign(mean(closes.slice(-20)) - mean(closes.slice(-60)));
  return { r20: change(20), r60: change(60), r120: change(120), trend };
}

export function sectorFlowTargets(data: Map<string, number[]>) {
  const full = [...data].flatMap(([symbol, prices]) => {
    const s = sector(prices);
    return !s || s.r60.limited ? [] : [{ symbol, value: s.r60.value }];
  }).sort((a, b) => b.value - a.value);
  return [...new Set([...full.slice(0, 3), ...full.slice(-3)].map(x => x.symbol))];
}

export function rotation(scores: { symbol: string; momentum: number; flow: number; discount: number }[]) {
  return { source: 'Longbridge Securities', ranked: scores.map(r => {
    if (![r.momentum, r.flow, r.discount].every(Number.isFinite)) throw new Error('Incomplete scores');
    return { symbol: r.symbol, score: .6 * r.momentum + .25 * r.flow + .15 * r.discount };
  }).sort((a, b) => b.score - a.score) };
}

type Signal = { id: string; revision: number; level: 'important' | 'watch'; text: string };

export function catalyst(signal: Signal[], prior: ReadonlyMap<string, number>) {
  const latest = new Map<string, Signal>();
  for (const item of signal) {
    if (item.revision > (prior.get(item.id) ?? -1) && item.revision > (latest.get(item.id)?.revision ?? -1)) {
      latest.set(item.id, { ...item, text: item.text.replace(/\s+/g, ' ').trim() });
    }
  }
  const ordered = [...latest.values()];
  const important = ordered.filter(r => r.level === 'important').slice(0, 3);
  const watch = ordered.filter(r => r.level === 'watch').slice(0, 8);
  const footer = '⚠️ 以上数据仅供参考，不构成投资建议。';
  return { important, watch, sparse: watch.length < 3, text: [...important, ...watch].map(r => r.text).concat(footer).join('\n') };
}

export function scanBudget(high: number, medium: number, low: number) {
  if (![high, medium, low].every(n => Number.isSafeInteger(n) && n >= 0)) throw new RangeError('Invalid group size');
  return { min: high * 8 + medium * 3 + low, max: high * 12 + medium * 4 + low };
}

export function validBrief(sections: string[], locale: 'en' | 'zh') {
  if (sections.length !== 5 || sections.some(s => !s.trim())) return false;
  const words = new Intl.Segmenter(locale, { granularity: 'word' }).segment(sections.join('\n'));
  return [...words].filter(x => x.isWordLike).length < 600;
}
