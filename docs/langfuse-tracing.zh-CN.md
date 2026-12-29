# Langfuse 追踪

在「设置 → 评测」配置主机与密钥。启用导出前，先确认目标主机和隐私级别适合本次研究。标准模式可能发送问题、答案和工具结果。

## 在样例评测期间保持 Langfuse 追踪在本地或禁用

仅使用 fixture 数据并不能决定追踪后端。以下操作仅控制 Langfuse 追踪；单独配置的评判模型仍可能发出外部请求。命令行会先检查是否启用了配置完整的 Langfuse 后端，再为 `--mode fixture` 选择本地后端。请在启动命令行的同一个终端中检查环境变量，并在本地样例运行时移除该变量：

```sh
printenv LANGFUSE_TRACING
unset LANGFUSE_TRACING
bun --no-env-file scripts/eval/run.ts --smoke --mode fixture
```

PowerShell 中：

```powershell
$env:LANGFUSE_TRACING
Remove-Item Env:LANGFUSE_TRACING -ErrorAction SilentlyContinue
bun --no-env-file scripts/eval/run.ts --smoke --mode fixture
```

## 启用追踪开关与配置后端

桌面端设置保存为开启时，即使 `LANGFUSE_TRACING=0`，追踪开关也仍然启用。设置关闭时，环境变量的值为 `1`、`true`、`yes` 或 `on` 都会启用追踪（去除首尾空白后，不区分大小写）。要在桌面端关闭 Langfuse 追踪，需要关闭已保存的设置，同时移除启动环境中的该变量。

启用追踪开关并不等于已选用 Langfuse：还需要同时配置公钥和密钥。桌面端后端优先使用已保存的凭证，也可以回退至环境变量中的凭证。命令行从环境读取 `LANGFUSE_PUBLIC_KEY`、`LANGFUSE_SECRET_KEY` 和可选的 `LANGFUSE_HOST`。仅提供凭证不会启用导出。

## 离线验证

[开关优先级测试](../packages/shared/src/evaluation/langfuse/tracing-flag.test.ts)使用合成凭证检查后端选择，不导出追踪数据：

```sh
bun test --isolate packages/shared/src/evaluation/langfuse/tracing-flag.test.ts
```

[离线回归](../scripts/contracts/tracing.test.ts)使用本地替身。[实时验收](../scripts/eval/langfuse-live.ts)会访问外部数据源，有凭证时还会向追踪服务写入数据。
