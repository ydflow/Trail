# longbridge-stock-research

Generates a concise equity research snapshot for a single stock by aggregating analyst consensus, key financials, valuation, 60-day price performance, and recent news — structured like a sell-side research brief.

## Workflow

1. Clarify an ambiguous market before looking up a security.
2. Run all five CLI commands (parallel is fine):
   - Analyst consensus estimates
   - Income statement (latest 4 quarters or annual)
   - Valuation snapshot
   - Recent news (latest 10 items)
   - 60-day daily candlestick
3. Synthesise into a structured research brief (see Output section).
4. Cite data source as **Longbridge Securities** / **数据来源：长桥证券** / **數據來源：長橋證券**.

## CLI

> If you're unsure of exact flag names or defaults, run `longbridge <subcommand> --help` first.

```bash
# Analyst consensus (target price, EPS estimates, rating distribution)
longbridge consensus <SYMBOL> --format json

# Income statement (revenue, net income, EPS — quarterly)
longbridge financial-report <SYMBOL> --kind IS --format json

# Valuation snapshot (PE / PB / PS / EV-EBITDA)
longbridge valuation <SYMBOL> --format json

# Recent news (latest 10 items)
longbridge news <SYMBOL> --count 10 --format json

# 60 daily returns
longbridge kline <SYMBOL> --period day --count 61 --format json
```

## Output

Structure the response as a research brief with these sections:

1. **Company snapshot** — name, market, sector, market cap, current price + 60-day change
2. **Financial highlights** — revenue / net income / EPS (last reported + YoY growth)
3. **Valuation** — PE / PB / PS vs industry median (if available)
4. **Analyst consensus** — avg target price, buy/hold/sell count, implied upside
5. **Price performance** — 60-day return, high/low range
6. **Key news** — top 3–5 items with date and one-line summary
7. **Investment considerations** — balanced bull/bear summary (2–3 points each)

## Error handling

| Situation                        | Simplified Chinese                               | Traditional Chinese / English                                                                |
| -------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — |
