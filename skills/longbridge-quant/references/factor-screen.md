# longbridge-factor-screen

Fundamental multi-factor screener. Applies user-defined thresholds across PE, PB, ROE, revenue growth, profit growth, and dividend yield to filter a candidate list and rank survivors by composite score.

## Supported factors

| Factor         | 简体         | 繁體         | Source CLI                        |
| -------------- | ------------ | ------------ | --------------------------------- |
| PE (TTM)       | 市盈率       | 市盈率       | `calc-index` or `valuation`       |
| PB             | 市净率       | 市淨率       | `calc-index` or `valuation`       |
| PS             | 市销率       | 市銷率       | `calc-index` or `valuation`       |
| ROE            | 净资产收益率 | 淨資產收益率 | `operating` or `financial-report` |
| Revenue YoY    | 营收增速     | 營收增速     | `operating` or `financial-report` |
| Net profit YoY | 净利润增速   | 淨利潤增速   | `operating` or `financial-report` |
| Dividend yield | 股息率       | 股息率       | `dividend` or `calc-index`        |

## Workflow

Agree on the universe and hard thresholds. Distinguish a value screen from a growth screen. Reject records missing required factors. Normalize comparable survivors together, reversing the valuation multiples. Disclose the weights, missing observations and partial coverage.

## CLI

```bash
# Step 0: discover flags
longbridge calc-index --help
longbridge operating --help
longbridge valuation --help
longbridge dividend --help

# Step 1: get universe (if using an index)
longbridge constituent 000300.SH --format json   # run --help for available flags

# Step 2: per-symbol data (repeat for each candidate)
longbridge calc-index 600519.SH --format json      # PE, PB, PS, dividend yield
# NOTE: `operating` returns data for HK stocks only; for US/A-share use financial-report instead
longbridge operating 700.HK --format json          # ROE, revenue/profit growth (HK only)
longbridge financial-report AAPL.US --format json  # US/A-share fallback; run --help for flags
longbridge dividend 600519.SH --format json        # dividend history
```

## Output

Report the data date, universe size, pass count and ranked components. Identify unsupported markets or unavailable valuation inputs. This screen is illustrative and is not investment advice.

## Limitations

- Screening is applied to a **user-supplied list or index constituents** — this is not a real-time full-market screener.
- Data is point-in-time from the last available report; forward-looking factors require analyst consensus (`longbridge-fundamental`).

## Error handling

| Situation                       | 简体                                         | 繁體                                         | English                                                               |
| ------------------------------- | -------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| `command not found: longbridge` | 回退到 MCP；否则告知安装 longbridge-terminal | 回退到 MCP；否則告知安裝 longbridge-terminal | Fall back to MCP; otherwise tell user to install longbridge-terminal. |
| stderr `not logged in`          | 请运行 `longbridge auth login`               | 請執行 `longbridge auth login`               | Run `longbridge auth login`.                                          |
| `calc-index` returns empty      | 该标的无估值数据，跳过或标注 N/A             | 該標的無估值數據，跳過或標注 N/A             | No valuation data; skip or mark N/A.                                  |
