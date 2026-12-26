# longbridge-valuation-methodology

A structured framework for selecting and applying valuation methods to listed companies using Longbridge data — from quick relative multiples to full DCF/SOTP builds.

## Workflow

1. Identify the company's industry and growth stage to select the appropriate method.
2. Fetch current valuation multiples: run `longbridge valuation <SYMBOL> --format json` (verify flags with `--help`).
3. Fetch industry context: run `longbridge industry-valuation <SYMBOL> --format json`.
4. Fetch income statement for margin/growth inputs: run `longbridge financial-report <SYMBOL> --kind IS --format json`.
5. Apply the framework table below; explain selected method(s), assumptions, and output.

## Valuation method selection guide

| Scenario                                | Preferred method | Why                                     |
| --------------------------------------- | ---------------- | --------------------------------------- |
| Stable earnings, mature company         | PE-Band / PB     | Simple; market-anchored                 |
| Asset-heavy (banks, insurance)          | PB-ROE           | Book value reflects true asset base     |
| Capital-intensive (telecom, utilities)  | EV/EBITDA        | Strips out D&A and leverage differences |
| High-growth, pre-profit (biotech, SaaS) | PS / DCF         | No earnings yet; revenue is the anchor  |
| Conglomerate / multi-segment            | SOTP             | Each segment deserves its own multiple  |
| Dividend-paying mature company          | DDM              | Intrinsic value from future dividends   |
| Asset-rich company (property)           | NAV              | Book value adjusted to market prices    |

## Method details

### Relative valuation

Use consistent trailing or forward earnings for historical PE bands. Compare PB at similar ROE and check the dispersion around the fitted line before interpreting a premium. Cyclical and loss-making companies may need normalized earnings, sales or asset measures.

Reconcile enterprise value, including debt and minority claims. Comparing gross-profit multiples can help when margins differ. A dividend perpetuity requires a sustainable growth rate below the cost of equity. For a discounted cash flow use the issuer's own assumptions. For a sum of parts check where holding-company cash and any discount enter the bridge.

## CLI

```bash
# Verify available flags first
longbridge valuation --help
longbridge industry-valuation --help
longbridge financial-report --help

# Fetch current multiples
longbridge valuation <SYMBOL> --format json

# Industry context
longbridge industry-valuation <SYMBOL> --format json

# Income statement for margin/growth
longbridge financial-report <SYMBOL> --kind IS --format json
```

## Output

Present:

1. Recommended valuation method(s) with rationale.
2. Current multiple vs historical percentile vs industry median.
3. Fair-value range under each method with key assumptions.
4. Summary: cheap / fair / expensive verdict with caveats.

## Error handling

| Situation                       | 简体回复                                           | 繁體回覆                                      | English reply                                                              |
| ------------------------------- | -------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------- |
| `command not found: longbridge` | 请安装 longbridge-terminal，或检查 MCP 配置。      | 請安裝 longbridge-terminal，或檢查 MCP 配置。 | Install longbridge-terminal or check MCP config.                           |
| No valuation data for symbol    | 该标的暂无估值数据，请检查代码格式（如 AAPL.US）。 | 該標的暫無估值數據，請確認代碼格式。          | No valuation data for this symbol; check the ticker format (e.g. AAPL.US). |
