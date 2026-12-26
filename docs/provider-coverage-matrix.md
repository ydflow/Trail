# 数据源覆盖范围

在仓库根目录运行 `bun scripts/contracts/providers.ts` 查看当前版本声明的市场、公司、研究和账户能力。追加 `--json` 可导出表格。该命令不读取密钥。

解读表格时还要考虑账户权限、数据延迟和证券类型。特别是 A 股，已启用的 [Tushare 路由](../packages/shared/src/providers/tushare/service.ts)只接管符合条件的股票和能力。行情与持仓请分别核实授权范围。

## 可核对的证据

- [适配器和路由测试](../packages/shared/src/providers/)使用注入的数据源。可在本机用 `bun test --isolate packages/shared/src/providers` 复验。
- [独立进程评测](../scripts/contracts/tracing.test.ts)运行正式评测命令并核对其输出，模型和追踪使用本地替身。
- [Windows beta.2 发布记录](releases/v0.4.0-beta.2-windows.md)和 [Windows beta.3 发布记录](releases/v0.4.0-beta.3-windows.md)只适用于记录内的版本和步骤。未列出的渠道、账户与版本均待补打包级复验。
