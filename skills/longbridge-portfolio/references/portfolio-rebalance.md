# longbridge-portfolio-rebalance

Prompt-only analysis skill. Compares current portfolio weights against user-provided target weights, computes drift, and produces a prioritised rebalance trade list with estimated transaction costs. Read-only — does not place orders.

## Workflow

1. Fetch current positions and total portfolio value.
2. Ask user for target weights if not provided (symbol → target % pairs).
3. Fetch current prices for all symbols.
4. Compute current weights and drift vs target.
5. Generate trade list: symbols to buy (underweight) and sell (overweight).
6. Estimate transaction costs using disclosed assumptions.
7. Present trade list sorted by drift magnitude (largest first).

## CLI

```bash
# Current holdings and portfolio value
longbridge portfolio --format json
longbridge positions --format json

# Current prices for each symbol in portfolio or target list (run concurrently)
longbridge quote <SYMBOL> --format json

# Maximum tradeable quantity (optional, for feasibility check)
longbridge max-qty <SYMBOL> --side buy --format json
```

## Report

Report source, portfolio value, currency, current and target weights, signed drift, lot-adjusted quantities, residual cash and estimated fees. Distinguish hypothetical trades from actual orders. Constraints, taxes and fees may make the target infeasible. This analysis does not authorize execution.

## Error handling

| Situation                       | 简体回复                                           | 繁體回復                                           | English reply                                                     |
| ------------------------------- | -------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
| No target weights provided      | 请告知目标配置，例如：AAPL 30%、TSLA 20%、现金 50% | 請告知目標配置，例如：AAPL 30%、TSLA 20%、現金 50% | Please provide target weights, e.g. AAPL 30%, TSLA 20%, cash 50%. |
| Quote unavailable for a symbol  | 跳过该标的，标注价格数据缺失                       | 略過該標的，標注價格數據缺失                       | Skip that symbol; note price data is unavailable.                 |
