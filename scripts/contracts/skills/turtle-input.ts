import type { Holding, AccountAssets, Kline } from '@finagent/core';
import type { CapabilityRegistry } from '@finagent/core';
import { MAINLAND_LISTINGS } from '../../../packages/core/src/mainland-listings.ts';
import { extractSymbol } from '../../../packages/shared/src/agent/intent-router.ts';
import { validateSymbol } from '../../../packages/longbridge-tools/src/validator.ts';

const currency = { SH: 'CNY', SZ: 'CNY', HK: 'HKD', US: 'USD', SG: 'SGD' } as const;
export function listing(input: string) {
  const value = input.trim();
  const explicit = extractSymbol(value);
  if (explicit && validateSymbol(explicit) && !explicit.endsWith('.HAS')) return { symbol: explicit, confirm: false };
  if (/^(?:茅台|贵州茅台)$/.test(value)) return { symbol: MAINLAND_LISTINGS.find(r => r.name === '贵州茅台')!.symbol, confirm: false };
  if (/^\d{6}$/.test(value)) {
    const exact = MAINLAND_LISTINGS.filter(r => r.symbol.startsWith(value + '.'));
    if (exact.length === 1) return { symbol: exact[0]!.symbol, confirm: false };
  }
  if (/^\d{1,5}$/.test(value)) return { symbol: value + '.HK', confirm: true };
  if (/^[a-z]{1,6}$/i.test(value)) return { symbol: value.toUpperCase() + '.US', confirm: false };
  return { confirm: true };
}

export function scanList(watchlist: string[], specific?: string[]) {
  const symbols = [...new Set(specific ?? watchlist)];
  if (!symbols.every(s => validateSymbol(s) && !s.endsWith('.HAS'))) throw new RangeError('Unresolved listing');
  return { symbols, offerIndex: !specific && !symbols.length };
}

// Only a caller with an explicit account grant can provide the corresponding read functions.
// No default registry, implicit account lookup or live CLI fallback.
type Grant = { assets?: () => Promise<AccountAssets[]>; positions?: () => Promise<Holding[]> };
interface Request {
  target: string; sizing: boolean; held: boolean; asked: boolean; equity?: number; latest?: number;
}
export async function turtleInput(req: Request, registry: CapabilityRegistry, grant: Grant = {}) {
  const { symbol, confirm } = listing(req.target);
  if (!symbol || confirm) return { symbol, ask: req.asked ? [] : ['listing'] };
  const code = currency[symbol.split('.')[1] as keyof typeof currency];
  const result = await registry.get('market.kline')!.execute({ symbol, period: '1d', limit: 60 }, {});
  const bars = result.data as Kline[];
  if (bars.length < 60) return { symbol, bars, ask: [] };
  const [assets, positions] = await Promise.allSettled([
    req.sizing && req.equity === undefined && grant.assets ? Promise.resolve().then(grant.assets) : [],
    req.held && req.latest === undefined && grant.positions ? Promise.resolve().then(grant.positions) : [],
  ] as const);
  const balances = assets.status === 'fulfilled' ? assets.value.filter(x => x.currency === code) : [];
  const held = positions.status === 'fulfilled' ? positions.value.filter(x => x.currency === code && x.symbol === symbol) : [];
  const equity = req.equity ?? (balances.length === 1 ? balances[0]!.netAssets : undefined);
  const holding = held.length === 1 ? held[0] : undefined;
  const missing: string[] = [];
  if (req.sizing && !(Number.isFinite(equity) && equity! > 0)) missing.push('equity');
  if (req.held && !req.latest && !holding?.costPrice) missing.push('cost');
  return { symbol, currency: code, bars, equity, lastEntry: req.latest, averageCost: holding?.costPrice,
    shares: holding?.quantity, ask: missing.length && !req.asked ? [missing.join('+')] : [] };
}
