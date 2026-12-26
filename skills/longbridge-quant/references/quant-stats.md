# longbridge-quant-stats

Apply rigorous statistical methods to financial time-series data retrieved from Longbridge — test assumptions before modelling, diagnose residuals, and produce statistically sound inferences.

## Selecting a test

Align comparable prices and explain any transformation. State the sampling frequency, missing dates, model terms and null before testing. Distinguish failing to reject a unit root from proving one. Use a cointegration test calibrated to the fitted relationship, and check that its assumptions hold.

For volatility clustering, examine ARCH effects before fitting a conditional variance model. Report estimation units, convergence, persistence and uncertainty. A threshold is illustrative and cannot establish stationarity on its own.

### Regression diagnostics

After running OLS (`statsmodels.api.OLS`), check:

| Test          | Purpose                             | Command                                                          |
| ------------- | ----------------------------------- | ---------------------------------------------------------------- |
| Durbin-Watson | Serial autocorrelation in residuals | `statsmodels.stats.stattools.durbin_watson(resid)`               |
| Breusch-Pagan | Heteroskedasticity                  | `statsmodels.stats.diagnostic.het_breuschpagan(resid, exog)`     |
| Jarque-Bera   | Normality of residuals              | `statsmodels.stats.stattools.jarque_bera(resid)`                 |
| VIF           | Multicollinearity                   | `statsmodels.stats.outliers_influence.variance_inflation_factor` |

Serial-correlation diagnostics are a prompt to investigate. When reporting bootstrap intervals, state the statistic, sampling unit, seed, number of draws and confidence level. Resampling individual observations can lose temporal dependence.

### Hypothesis tests

| Test                | Use case                                    | Function                                     |
| ------------------- | ------------------------------------------- | -------------------------------------------- |
| t-test (one sample) | Is mean IC > 0?                             | `scipy.stats.ttest_1samp(ic_series, 0)`      |
| t-test (two sample) | Is long portfolio return > short portfolio? | `scipy.stats.ttest_ind(long_ret, short_ret)` |
| F-test / ANOVA      | Are returns different across deciles?       | `scipy.stats.f_oneway(*decile_returns)`      |
| Mann-Whitney U      | Non-parametric alternative to t-test        | `scipy.stats.mannwhitneyu(a, b)`             |

## CLI

```bash
longbridge kline --help
longbridge kline <SYMBOL> --period day --count 252 --format json
```

## Output

For each test present:

1. Test name and null hypothesis.
2. Test statistic and p-value.
3. Critical values (where applicable).
4. Conclusion at 5% significance.
5. Practical implication for the user's use case.

## Error handling

| Situation                             | 简体回复                                              | 繁體回覆                                              | English reply                                                  |
| ------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------- |
| `command not found: longbridge`       | 请安装 longbridge-terminal 或检查 MCP 配置。          | 請安裝 longbridge-terminal 或檢查 MCP 配置。          | Install longbridge-terminal or check MCP config.               |
| `ModuleNotFoundError: statsmodels`    | 请运行 `pip install statsmodels scipy numpy pandas`。 | 請執行 `pip install statsmodels scipy numpy pandas`。 | Run `pip install statsmodels scipy numpy pandas`.              |
| Insufficient data (< 30 observations) | 样本量过小，统计结论可靠性有限，建议延长数据期。      | 樣本量過小，建議延長數據期。                          | Sample too small; extend the data period for reliable results. |
| ARCH module missing for GARCH         | 请运行 `pip install arch` 以使用 GARCH 模型。         | 請執行 `pip install arch` 以使用 GARCH 模型。         | Run `pip install arch` for GARCH modelling.                    |
