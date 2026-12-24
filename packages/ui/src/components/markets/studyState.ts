import { atom } from 'jotai';
import { parseCriteria, quarterEnd, type Criterion } from '@finagent/core';
import { persistedAtom } from '../../lib/persistedPrefs';

export const shanghaiDay = () => new Date(Date.now()+8*3600000).toISOString().slice(0,10);
export function validStudyCutoff(period: string, cutoff: string) {
  if (!cutoff || cutoff < period || cutoff > shanghaiDay()) return false;
  const date = new Date(cutoff + 'T00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === cutoff;
}
export function periods() {
  const day = shanghaiDay();
  return Array.from({ length: 40 }, (_,i) => quarterEnd(Number(day.slice(0,4)),Math.ceil(Number(day.slice(5,7))/3)-i))
    .filter(date => date < day);
}
export type Screen = { period: string; cutoff: string; scope: string; rules: Criterion[]; query: string };
type MetricTab = 'trend' | 'earn' | 'custom';
export type Comparison = { tab?: MetricTab; period: string; cutoff: string; symbols: string[]; fields: StudyFields };
export type StudyFields = [Criterion['key'],Criterion['key']];
export const screenAtom = atom<Screen>({ period: periods()[0], cutoff: shanghaiDay(), scope:'all',
  query:'', rules:parseCriteria('合同负债下降、销售收现增长') });
export const comparingAtom = atom<{ tab: MetricTab | 'value' | 'policy'; fields: StudyFields }>({
  tab:'trend', fields:['balance','cash'],
});
export const screensAtom = persistedAtom<Screen[]>('statementScreens',[]);
export const historyAtom = persistedAtom<Screen[]>('statementHistory',[]);
export const comparisonsAtom = persistedAtom<Comparison[]>('statementComparisons',[]);
export function prepend<T>(items:T[], item:T) {
  return [item,...items.filter(v => JSON.stringify(v)!==JSON.stringify(item))].slice(0,30);
}
