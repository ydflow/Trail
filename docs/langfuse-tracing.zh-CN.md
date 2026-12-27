# Langfuse 追踪

在「设置 → 评测」配置主机与密钥。启用导出前，先确认目标主机和隐私级别适合本次研究。标准模式可能发送问题、答案和工具结果。

命令行从环境读取 `LANGFUSE_PUBLIC_KEY`、`LANGFUSE_SECRET_KEY` 和可选的 `LANGFUSE_HOST`。桌面端若已开启追踪，需在设置中关闭，并移除环境中的启用标志。详见[开关优先级测试](../packages/shared/src/evaluation/langfuse/tracing-flag.test.ts)。

[离线回归](../scripts/contracts/tracing.test.ts)使用本地替身。[实时验收](../scripts/eval/langfuse-live.ts)会访问外部数据源，有凭证时还会向追踪服务写入数据。
