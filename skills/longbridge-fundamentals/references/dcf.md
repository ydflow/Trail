# longbridge-dcf

Build a step-by-step DCF model for any listed company using Longbridge financial data, arriving at an intrinsic value per share and margin of safety versus the current price.

## Workflow

### Step 1 — Fetch raw financial data

```bash
# Cash flow statement (FCF inputs)
longbridge financial-report <SYMBOL> --kind CF --format json

# Income statement (revenue growth, margins)
longbridge financial-report <SYMBOL> --kind IS --format json

# Beta and market cap for WACC
longbridge calc-index <SYMBOL> --format json
```

## Assumptions

Use comparable annual periods and a consistent capex sign. Historical operating cash less capex is a diagnostic. For the enterprise forecast use unlevered free cash flow, with reinvestment, working capital and taxes made explicit. Explain any transition from negative cash flow instead of extrapolating a compound growth rate through zero.

Use a dated risk-free rate and premium for the valuation currency, beta from an aligned benchmark and debt cost consistent with the tax treatment. Match WACC to the projected flows. Discount the terminal amount at the end of the explicit forecast. A perpetual growth rate at or above WACC is invalid.

Deduct net debt once. Reconcile any other adjustments and diluted shares to filings. State why the chosen scenarios, terminal growth and discount rates fit this issuer.

## Output

Present results as:

1. Historical FCF table (3–5 years).
2. Projected FCF table (5 years, 3 scenarios if requested).
3. WACC components breakdown.
4. Intrinsic value per share.
5. Margin of safety vs current price.
6. Sensitivity matrix (WACC × terminal growth rate).
7. Key assumptions and caveats.

Always include a disclaimer: DCF is highly sensitive to assumptions; treat output as a range, not a precise target.

## Error handling

| Situation                       | 简体回复                                               | 繁體回覆                                     | English reply                                                                            |
| ------------------------------- | ------------------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `command not found: longbridge` | 请安装 longbridge-terminal 或检查 MCP 配置。           | 請安裝 longbridge-terminal 或檢查 MCP 配置。 | Install longbridge-terminal or check MCP config.                                         |
| No CF data available            | 该标的暂无现金流数据，可能是上市不足三年或非标准财报。 | 該標的暫無現金流數據，可能是上市不足三年。   | No cash flow data; the company may be too recently listed or use non-standard reporting. |
| Negative FCF history            | 历史 FCF 为负，DCF 模型需用户提供未来盈利假设。        | 歷史 FCF 為負，需用戶提供未來盈利假設。      | Historical FCF is negative; DCF requires user-supplied future profitability assumptions. |
