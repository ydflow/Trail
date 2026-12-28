# 数据源覆盖范围

在仓库根目录运行 `bun scripts/contracts/providers.ts` 查看当前版本声明的市场、公司、研究和账户能力。追加 `--json` 可导出表格。该命令不读取密钥。

解读表格时还要考虑账户权限、数据延迟和证券类型。特别是 A 股，已启用的 [Tushare 路由](../packages/shared/src/providers/tushare/service.ts)只接管符合条件的股票和能力，规则见[下文](#tushare-的沪深日终数据)。行情与持仓请分别核实授权范围。

## Tushare 的沪深日终数据

[`TUSHARE_CAPABILITIES`](../packages/core/src/index.ts) 声明下表六项能力，由 [Tushare 适配器](../packages/shared/src/providers/tushare/adapter.ts)实现。只适用于代码为 `60xxxx.SH`、`68xxxx.SH`、`00xxxx.SZ` 和 `30xxxx.SZ` 的沪深股票，不含北交所、B 股、基金和指数。

| 能力 | 内容与限制 |
|---|---|
| `market.quote` | 最近一根日线的未复权收盘价，属于日终数据，不是实时报价 |
| `market.kline` | 日、周、月 K 线，周线和月线由日线合成。不支持分时和分钟 K 线 |
| `market.capitalFlow` | 最近交易日的资金流向 |
| `company.profile` | 名称、行业、地区和上市日期 |
| `company.valuation` | 最近交易日的市盈率、市净率和市值等指标 |
| `company.financials` | 合并利润表、资产负债表和现金流量表 |

### 路由规则

桌面主进程在 [`kernelHost.ts`](../apps/electron/src/main/kernelHost.ts) 中向路由器传入 `selectExclusive`、`resolveRouting` 和 `isEnabled`。[路由器](../packages/shared/src/providers/router.ts)先用 `selectExclusive` 询问 `TushareService.route`，没有命中才进入主备链。主备链默认以长桥为主、Massive 为备，只调用已启用且声明了该能力的数据源。

| 请求 | Tushare | 结果 |
|---|---|---|
| `600519.SH` 的 `market.quote` | 已启用 | 命中，直接返回 Tushare 的结果 |
| `600519.SH` 的 `market.quote` | 未启用 | 未命中，走主备链 |
| `AAPL.US` 的 `market.quote` | 已启用 | 市场不符，未命中，走主备链 |
| `600519.SH` 的 `market.intraday` | 已启用 | 能力未声明，未命中，走主备链 |
| `600519.SH` 的 `market.kline`，周期 `1m` | 已启用 | 命中后返回 `UNSUPPORTED_CAPABILITY`，不走主备链 |
| `600519.SH` 的 `market.quote`，Token 失效或请求超限 | 已启用 | 命中后返回 `AUTH_EXPIRED` 或 `RATE_LIMITED`，不走主备链 |

未命中时不会请求 Tushare。命中后无论成功还是失败，路由器都原样返回 Tushare 的结果，不换用长桥或 Massive。选源只看启用状态、能力和证券，不看 K 线周期，因此分钟 K 线也会命中。

界面的以下读取通过[主进程 IPC](../apps/electron/src/main/index.ts) 直接调用 `TushareService`，不经过路由器和下文的 `MarketDataService`。Tushare 未启用时直接报错，不走主备链。

- 「财务」页的三张报表和资金流向。
- 「行情」页的复权因子（`adj_factor`）和沪深 300 日收盘价（`index_daily`，仅 `000300.SH`），不属于上述六项能力。只有日线来自 Tushare，并且选择复权或对照同期沪深 300 时才[读取](../packages/ui/src/components/markets/useSessions.ts)。

### 缓存

- 桌面主进程没有向路由器传入 `cache`、`retry` 和 `breaker`，网关缓存、重试和熔断均未启用。专属路由在读取网关缓存之前返回。
- [`TushareService`](../packages/shared/src/providers/tushare/service.ts) 合并同时发出的相同查询，并将非空结果在内存中最多保留 30 秒。`stock_basic` 的结果不保留，本地股票目录中没有该证券时，先后读取 `company.profile` 会重复请求。接口返回 `PERMISSION_DENIED` 或 `RATE_LIMITED` 后，60 秒内不再请求该接口。「测试并启用」和公告同步直接请求接口，不使用这些缓存和限制。
- 界面读取的报价、K 线、公司资料和估值还经过 [`MarketDataService`](../packages/shared/src/agent/market-data-service.ts)，分别缓存 30 秒、5 分钟、10 分钟和 10 分钟。更改 Token、启用或停用 Tushare 时，两层缓存一起清空。

## 可核对的证据

- [适配器和路由测试](../packages/shared/src/providers/)使用注入的数据源。可在本机用 `bun test --isolate packages/shared/src/providers` 复验。
- Tushare 的[适配器测试](../packages/shared/src/providers/tushare/adapter.test.ts)和[服务测试](../packages/shared/src/providers/tushare/service.test.ts)使用模拟响应，不需要账号。前者核对能力、证券范围和 K 线周期，后者核对启用、选源、请求合并与限流，以及复权因子和沪深 300 的读取条件。测试没有同时注册备源，命中失败后不换源的结论来自路由器源码。
- 主进程接线以 [`kernelHost.ts`](../apps/electron/src/main/kernelHost.ts) 的构造参数为准。[主进程测试](../apps/electron/src/main/kernelHost.test.ts)用替身代替路由器和 Tushare 服务，不验证这条接线。
- Tushare 真实服务没有归档的验证记录。设置中的「测试并启用」会用已保存的 Token 查询 `600519.SH`，结果只对该 Token 和当时的权限有效。
- [独立进程评测](../scripts/contracts/tracing.test.ts)运行正式评测命令并核对其输出，模型和追踪使用本地替身。
- [Windows beta.2 发布记录](releases/v0.4.0-beta.2-windows.md)和 [Windows beta.3 发布记录](releases/v0.4.0-beta.3-windows.md)只适用于记录内的版本和步骤。未列出的渠道、账户与版本均待补打包级复验。
