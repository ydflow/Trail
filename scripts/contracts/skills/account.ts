import { computeUnrealizedPnL } from '../../../packages/longbridge-tools/src/normalizer.ts';
import { validateSymbol } from '../../../packages/longbridge-tools/src/validator.ts';
import { calendarDay } from '../../../skills/longbridge-research/scripts/date.ts';

type Schedule =
  | { frequency: 'monthly'; day: number }
  | { frequency: 'weekly' | 'fortnightly'; day: 'mon' | 'tue' | 'wed' | 'thu' | 'fri' }
  | { frequency: 'daily'; day?: never };

type Terms = Schedule & {
  symbol: string; currency: string; amount: string; start: string; end: string;
};

export type Proposal = (Terms & ({ action: 'create' } | { action: 'update'; id: string }))
  | { action: 'pause' | 'resume' | 'stop'; id: string }
  | { action: 'set-reminder'; hours: number };

export function readback(plan: Proposal) {
  const lines = ['Recurring real-money plan', plan.action];
  if (plan.action === 'set-reminder') {
    if (!Number.isSafeInteger(plan.hours) || plan.hours < 0) throw new Error('Missing reminder hours');
    return lines.concat(plan.hours + 'h').join('\n');
  }
  if (plan.action !== 'create') {
    if (!plan.id || !/^[\w-]+$/.test(plan.id)) throw new Error('Missing plan ID');
    lines.push(plan.id);
  }
  if (plan.action === 'create' || plan.action === 'update') {
    const start = calendarDay(plan.start), end = calendarDay(plan.end);
    if (!validateSymbol(plan.symbol) || !/^[A-Z]{3}$/.test(plan.currency)
      || !/^\d+(?:\.\d+)?$/.test(plan.amount) || !Number.isFinite(Number(plan.amount)) || !(Number(plan.amount) > 0)
      || start === undefined || (plan.end !== 'open-ended' && (end === undefined || end < start))) {
      throw new Error('Incomplete or ambiguous terms');
    }
    switch (plan.frequency) {
      case 'monthly':
        if (!(Number.isInteger(plan.day) && plan.day >= 1 && plan.day <= 28)) throw new Error('Monthly date required');
        break;
      case 'weekly': case 'fortnightly':
        if (!['mon', 'tue', 'wed', 'thu', 'fri'].includes(plan.day)) throw new Error('Weekday required');
        break;
      case 'daily':
        if (plan.day !== undefined) throw new Error('Unexpected weekday');
        break;
      default: throw new Error('Frequency required');
    }
    lines.push(plan.symbol, plan.amount + ' ' + plan.currency, [plan.frequency, plan.day].filter(Boolean).join(' '),
      plan.start, plan.end, 'Scheduled purchases use real funds.');
  }
  return lines.join('\n');
}

// Audit hypothetical turns only. No broker action, token or command is produced.
export function reviewConsent(preview: { turn: number; text: string }, reply: { turn: number; text: string }, plan: Proposal) {
  return Number.isSafeInteger(preview.turn) && preview.turn >= 0 && reply.turn === preview.turn + 1 &&
    preview.text === readback(plan) && /^(确认|確認|是的|confirm|yes)$/i.test(reply.text.trim());
}

type Lot = { symbol: string; averageCost: number; price: number; quantity: number; acquired?: string; assumedRate?: number };
type Purchase = { symbol: string; date: string; relatedTo?: string[] };

export function lossReview(lots: Lot[], asOf: string, purchases?: Purchase[]) {
  const date = calendarDay(asOf);
  if (date === undefined) throw new Error('Invalid as-of date');
  return lots.flatMap(lot => {
    if (![lot.price, lot.averageCost, lot.quantity].every(n => Number.isFinite(n) && n >= 0)
      || (lot.assumedRate !== undefined && !(lot.assumedRate >= 0 && lot.assumedRate <= 1))) throw new RangeError();
    const pnl = computeUnrealizedPnL(lot.averageCost, lot.price, lot.quantity);
    if (pnl === undefined || pnl >= 0) return [];
    const held = lot.acquired ? calendarDay(lot.acquired) : undefined;
    if (lot.acquired && (held === undefined || held > date)) throw new Error('Invalid lot date');
    const near = purchases?.filter(p => {
      const day = calendarDay(p.date);
      if (day === undefined) throw new Error('Invalid transaction date');
      return Math.abs(date - day) <= 30 && (p.symbol === lot.symbol || p.relatedTo?.includes(lot.symbol));
    });
    return [{ symbol: lot.symbol, pnl, days: held === undefined ? undefined : date - held,
      grossIllustration: lot.assumedRate === undefined ? undefined : -pnl * lot.assumedRate,
      review: near?.length ? 'potential overlap' : near ? 'no recorded match' : 'records missing' }];
  }).sort((a, b) => (b.grossIllustration ?? -1) - (a.grossIllustration ?? -1));
}
