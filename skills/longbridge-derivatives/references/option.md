# option

## Contract symbols

Use the exact symbol returned by the chain. The Longbridge example `AAPL240119C190000` denotes the 2024-01-19 call at $190. Its strike is unpadded.

## Two-step option discovery

| User input | Strategy |
|---|---|
| Full OCC symbol | `option quote <symbol>` directly |
| Underlying + expiry + strike + call/put | `option chain <UL> --date <d>` to find OCC code → `option quote` |
| Underlying + window only | `option chain <UL>` to list expiries; ask user to pick |

## Term mapping

| User says | Term |
|---|---|
| 认购证 / 牛证 / call | Call |
| 认沽证 / 熊证 / put | Put |
| 行权价 / strike | Strike |
| 到期日 / expiry | Expiry |
| 隐含波动率 / IV | Implied volatility |

## Output fields

- `option quote`: IV, delta, gamma, theta, vega, strike, expiry, last, volume, open_interest
- `option chain` (no date): array of `{expiry_date}`
- `option chain --date`: array of `{strike, call_symbol, put_symbol, standard}`
- `option volume`: real-time call / put volume snapshot
