# longbridge-fx-carry

FX carry-trade analysis — evaluate interest-rate differential, historical carry returns, and key risks for currency pairs.

## Common carry pairs

| Pair    | 高息货币 / High-yield | 低息货币 / Low-yield | 典型场景        |
| ------- | --------------------- | -------------------- | --------------- |
| AUD/JPY | AUD                   | JPY                  | Risk-on carry   |
| NZD/USD | NZD                   | USD                  | Commodity carry |
| MXN/JPY | MXN                   | JPY                  | EM carry        |
| TRY/USD | TRY                   | USD                  | High-risk EM    |
| BRL/JPY | BRL                   | JPY                  | EM carry        |

> If unsure of exact flag names, run `longbridge <subcommand> --help` before proceeding.

## Workflow

1. Identify the carry pair(s) from the user's prompt; default to AUD/JPY, NZD/USD, MXN/JPY if unspecified.
2. Fetch current spot rates for all relevant currencies.
3. Verify same-date lending and funding rates, quote currency and units. Label the spread divided by annualized volatility as a simplified proxy. Omit it if the denominator is missing or zero.
4. Assess sensitivity to exchange-rate moves, funding costs and a sudden carry unwind.

## CLI

```bash
# Spot exchange rates
longbridge exchange-rate --format json

# Historical FX price series (if supported by the CLI)
longbridge kline <FX_PAIR> --period day --count 60 --format json
```

Report the pair, observation dates, rate difference, volatility window and limitations. Do not treat the interest differential as a realized return.

## Error handling

| Situation                       | 简体回复                                     | 繁體回復                                     | English reply                                                         |
| ------------------------------- | -------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| FX pair not supported           | 该货币对暂不支持，请尝试其他主要货币对。     | 該貨幣對暫不支援，請嘗試其他主要貨幣對。     | This FX pair is not supported — try a major currency pair.            |
| Historical FX data unavailable  | 历史汇率数据不可用，仅提供当前利差分析。     | 歷史匯率數據不可用，僅提供當前利差分析。     | Historical FX data unavailable — providing current differential only. |
| `command not found: longbridge` | 请安装 longbridge-terminal 或通过 MCP 连接。 | 請安裝 longbridge-terminal 或透過 MCP 連線。 | Install longbridge-terminal or connect via MCP.                       |
| `not logged in`                 | 请运行 `longbridge auth login`。             | 請執行 `longbridge auth login`。             | Run `longbridge auth login`.                                          |
