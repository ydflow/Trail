import type { Calculation, CheckSource } from '@finagent/core';

export type Operand = Required<Pick<CheckSource, 'version' | 'symbol' | 'field' | 'period' | 'basis' | 'unit' | 'value' | 'currency'>>;
type Operation = 'peTtm' | 'change' | 'amount' | 'value';
const scale = 100_000_000n;
const money = new Map([['元', 1n], ['千元', 1_000n], ['万元', 10_000n], ['亿元', scale]]);
export function yuanFactor(unit: string) {
  return money.get(unit);
}

// Do not divide rounded display amounts, parse scientific notation, or silently turn a blank into zero.
export function decimal(value: string) {
  if (value.length > 48 || !/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,8})?$/.test(value)) return;
  const [whole, fraction = ''] = value.replace(/[,+-]/g, '').split('.');
  return BigInt(whole + fraction.padEnd(8, '0')) * (value.startsWith('-') ? -1n : 1n);
}

function quotient(x: bigint, y: bigint) {
  const n = x < 0n ? -x : x;
  const d = y < 0n ? -y : y;
  const cents = (n * 200n + d) / (d * 2n);
  return ((x < 0n) !== (y < 0n) && cents ? '-' : '') + cents / 100n + '.' + String(cents % 100n).padStart(2, '0');
}

export function yuanInHundredMillions(value: string) {
  const x = decimal(value);
  return x === undefined ? undefined : quotient(x, scale * scale);
}

export function changePercent(current: string, prior: string) {
  const a = decimal(current);
  const b = decimal(prior);
  return a !== undefined && b !== undefined && b > 0n ? quotient((a - b) * 100n, b) : undefined;
}

function result(expected: string, formula: string, unit: string, draft = expected, denominator?: string): Calculation {
  return { expected, draft, unit, formula: formula + ' = ' + expected + ' ' + unit, denominator,
    status: decimal(draft) === decimal(expected) ? 'supported' : 'contradicted' };
}

export function gap(reason: Calculation['reason'] = 'missing'): Calculation {
  return { status: 'insufficient_evidence', reason };
}

export function calculate(op: Operation, inputs: Operand[], draft?: string): Calculation {
  const [a, b] = inputs;
  if (inputs.length !== (op === 'change' || op === 'peTtm' ? 2 : 1) ||
      inputs.some(i => !i.symbol || !i.period || !i.version || !i.field || !i.unit || !i.currency)) return gap();
  const x = decimal(a.value);
  if (x === undefined) return gap('invalid');
  if (op === 'value') return result(a.value, a.field, a.unit, draft);
  const unit = yuanFactor(a.unit);
  if (!unit || a.currency !== 'CNY') return gap('basis');
  if (op === 'amount') return result(quotient(x * unit, scale * scale),
    a.value + ' ' + a.unit + ' ÷ ' + scale / unit, '亿元', draft);
  if (a.symbol !== b.symbol || a.currency !== b.currency) return gap('basis');
  const y = decimal(b.value);
  if (y === undefined) return gap('invalid');
  if (y === 0n) return gap('zero');
  if (op === 'peTtm') {
    if (a.field !== 'lastPrice' || b.field !== 'epsTtm' || a.basis !== 'spot' || b.basis !== 'ttm' ||
        a.unit !== '元' || b.unit !== '元' || x <= 0n || y < 0n) return gap('basis');
    return result(quotient(x, y), a.value + ' ÷ ' + b.value, '倍', draft, b.value);
  }
  const base = yuanFactor(b.unit);
  if (!base || a.field !== b.field || a.basis !== b.basis || a.period <= b.period || y < 0n ||
      !['quarter', 'ytd', 'balance'].includes(a.basis) ||
      (a.basis === 'ytd' && a.period.slice(5) !== b.period.slice(5))) return gap('basis');
  const divisor = b.value + ' ' + b.unit;
  return result(quotient((x * unit - y * base) * 100n, y * base),
    '(' + a.value + ' ' + a.unit + ' − ' + divisor + ') ÷ ' + divisor + ' × 100', '%', draft, divisor);
}
