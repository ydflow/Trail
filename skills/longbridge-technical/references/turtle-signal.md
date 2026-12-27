# 海龟策略复核

先区分原理解释和历史信号复核。使用同一上市地、复权口径与币种，排除停牌、退市以及尚未收盘或仅含盘前盘后价格的日线。

```bash
longbridge kline <SYMBOL> --period day --count 60 --format json
```

离线脚本 `scripts/turtle_signal.py` 从标准输入读取 JSON 对象。`symbol` 代表完整代码，`bars` 是按时间递增的日线数组，核实正式收盘后才传 `confirmedClose: true`。默认输出结构化结果，`--brief` 和 `--full` 生成中文卡片。

按需提供 `system`（S1 或 S2）、`currency`、`equity`、`lastEntry`、`averageCost` 和 `shares`。成交均价只能作估算，不能当成最后一次入场价。账户数据须先获得授权，缺少输入时可只复核价格信号。

```bash
longbridge assets --format json
longbridge positions --format json
longbridge order --history --symbol <SYMBOL> --format json
```

普通成交记录不证明交易属于 S1。只有能核对系统、代码、方向与成对成交时，才提供 `previous` 记录。区分无记录与未核查。日线成交额和参考池归属也可能缺失。

波幅、止损和流动性检查均为策略假设。复核当日可卖数量、跳空风险及[上交所](https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/exchange/c/c_20260424_10816482.shtml)或[深交所](https://www.szse.cn/lawrules/rule/trade/current/t20260424_620190.html)等适用规则。价格条件触发不保证成交。仅供参考，不构成投资建议。
