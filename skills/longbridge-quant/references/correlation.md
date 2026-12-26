# longbridge-correlation

Computes pairwise return correlations and cointegration statistics for a basket of 2–10 symbols. Helps identify diversification opportunities, highly correlated pairs (pairs-trading candidates), and portfolio concentration risks.

## Workflow

Compare two to ten instruments on common dated closes. Preserve the sign when comparing strength. Contrast Pearson and rank correlation, and show how the strongest pair varies across rolling windows. Explain the effect of excluded dates and avoid inferring cointegration from correlation.

## CLI

```bash
longbridge kline --help

# Repeat for each symbol (2–10)
longbridge kline <SYMBOL> --period day --count 252 --format json
```

## Output

| Metric           | 简体           | 繁體           | English                    |
| ---------------- | -------------- | -------------- | -------------------------- |
| Pearson ρ matrix | 皮尔森相关矩阵 | 皮爾森相關矩陣 | Pearson correlation matrix |
| Spearman ρ       | 斯皮尔曼相关   | 斯皮爾曼相關   | Spearman correlation       |
| Rolling 60d corr | 60日滚动相关   | 60日滾動相關   | 60-day rolling correlation |
| Residual ADF | 残差单位根检验 | 殘差單根檢定 | Residual unit root diagnostic |
| Half-life        | 半衰期（天）   | 半衰期（天）   | Half-life (days)           |
| Cluster          | 相关聚类       | 相關聚類       | Correlation cluster        |

Show the observation count, source and material changes. Treat any color scale as a display aid.

## Error handling

| Situation                        | 简体回复                                  | 繁體回復                                  | English reply                                   |
| -------------------------------- | ----------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| `command not found: longbridge`  | 回退到 MCP 或提示安装 longbridge-terminal | 回退到 MCP 或提示安裝 longbridge-terminal | Fall back to MCP or install longbridge-terminal |
| `not logged in` / `unauthorized` | 请运行 `longbridge auth login`            | 請執行 `longbridge auth login`            | Run `longbridge auth login`                     |
