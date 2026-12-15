// Synthetic CLI responses only. Parsing, routing, research and storage run in
// the application. Unknown operations fail instead of consulting a provider.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
const [, , method, symbol] = process.argv;

// The flow test holds one CLI response until the UI has cancelled its run.
// Only the isolated fixture process observes these test-profile markers.
let pe = 12;
if (method === 'calc-index' && process.env.TRAIL_OFFLINE_PROBE === 'isolated') {
  const profile = process.env.FINAGENT_USER_DATA_DIR;
  const deadline = Date.now() + 20_000;
  while (existsSync(join(profile, 'hold-valuation'))) {
    if (Date.now() > deadline) throw new Error('Valuation fixture was not released');
    await delay(50);
  }
  if (existsSync(join(profile, 'fail-valuation'))) throw new Error('Offline valuation unavailable');
  if (existsSync(join(profile, 'revised-valuation'))) pe = 45;
}
const names = {
  '600519.SH': '贵州茅台', '300750.SZ': '宁德时代', '600276.SH': '恒瑞医药',
  '688981.SH': '中芯国际', '002594.SZ': '比亚迪',
};
const timestamp = 1793607300;
if (!['portfolio', '--version'].includes(method) && !Object.hasOwn(names, symbol)) {
  throw new Error('No offline fixture for ' + symbol);
}
const verification = process.env.TRAIL_OFFLINE_PROBE === 'isolated' &&
  existsSync(join(process.env.FINAGENT_USER_DATA_DIR, 'verify-ttm'));
const last = verification ? 128.50 : symbol === '300750.SZ' ? 99 : 100 + (symbol.charCodeAt(0) % 13);
// Exercise both price directions on the same four-card watchlist.
const falling = symbol === '300750.SZ' || symbol === '688981.SH';
const prev = last + (falling ? 1 : -2);
const currency = 'CNY';
function response() {
  switch (method) {
    case '--version': return 'offline-fixture';
    case 'quote': return { symbol, last_price: last, prev_close: prev, volume: 10000, timestamp };
    case 'static': return { symbol, name: names[symbol], currency, lot_size: 100, ...(verification && { eps_ttm: 5.14 }) };
    case 'calc-index': return { symbol, pe, pb: 2, dps_rate: 0.03, turnover_rate: 0.02, total_market_value: 1000000 };
    case 'financial-report': return { list: { IS: { indicators: [{ title: 'Synthetic',
      accounts: [{ field: 'Revenue', name: '收入', values: [
        { fp_end: 1767139200, period: 'FY 2025', year: 2025, value: 120000 },
      ] }],
    }] } } };
    case 'dividend': return [{ id: 'sample', desc: '0.25 ' + currency, ex_date: '2026.03.20' }];
    case 'kline': return Array.from({ length: 30 }, (_, index) => {
      const seed = symbol.charCodeAt(2) + symbol.charCodeAt(4);
      const noise = Math.sin(seed * (index + 1)) + 0.8 * Math.sin(seed + index / 2);
      const close = index === 29 ? last : index === 28 ? prev
        : prev - (last - prev) * (28 - index) / 10 + noise;
      return { symbol, adjustment: 'none', timestamp: timestamp - (29 - index) * 86400, open: close - 1,
        high: close + 1, low: close - 2, close, volume: 1000 + index };
    });
    case 'portfolio': return {
      overview: { currency, total_asset: '30000', market_cap: '20100', total_cash: '9900',
        total_pl: '300', total_today_pl: '100', risk_level: 0 },
      market_accounts: { CN: { market: 'CN', currency, net_assets: '30000', market_value: '20100',
        balance: '9900', pl: '300', today_pl: '100' } },
      holdings: [
        { symbol: '600519.SH', name: names['600519.SH'], currency, quantity: '100', available_quantity: '100',
          market_price: '102', prev_close: '100', cost_price: '98', market_value: '10200' },
        { symbol: '300750.SZ', name: names['300750.SZ'], currency, quantity: '100', available_quantity: '100',
          market_price: '99', prev_close: '100', cost_price: '100', market_value: '9900' },
      ],
    };
    default: throw new Error('No offline fixture for ' + method);
  }
}
process.stdout.write(JSON.stringify(response()));
