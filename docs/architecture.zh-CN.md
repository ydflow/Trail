# 研迹桌面端的架构取舍

[English](architecture.md)

## 刷新窗口后，如何接着看回答？

主进程保管会话。窗口可以通过[回放接口](../packages/shared/src/kernel/stream-replay.e2e.test.ts)请求错过的事件，确认本次运行是否结束，无需重复查询。窗口通过[预加载桥](../apps/electron/src/preload/index.ts)查询连接状态，[凭据存储](../apps/electron/src/main/credentialStore.ts)留在主进程。

## 这次提问指向哪份材料？

同一段对话可能涉及多只证券。[当前选择](../packages/shared/src/agent/workspace-context.test.ts)让“这份报告”在本轮有明确的指向。之后切换报告，先前的回答仍应对应当时的证据。即使共用一个运行进程，[各会话的上下文也彼此独立](../packages/shared/src/kernel/run-manager.test.ts)。

## 这笔行情来自哪里？

首选数据源可能暂时不可用，备用源的市场覆盖和行情时效又可能不同。复核报价时，关键是知道实际提供数据的一方。[报价来源测试](../packages/shared/src/kernel/quote-provenance-acceptance.test.ts)检验了切换到备用源、保存并重新读取证据后，来源是否仍然准确。

## 报价如何到达界面？

[`fetchQuoteAtom`](../packages/ui/src/atoms/quoteAtoms.ts) 向渲染进程客户端请求 `market.getQuote`。在桌面应用中，这个客户端是 [`finagentClient.ts`](../apps/electron/src/renderer/finagentClient.ts)，它通过[预加载桥](../apps/electron/src/preload/index.ts)把调用以 `market:getQuote` 转发出去。[主进程处理](../apps/electron/src/main/index.ts)用 [`toIpcResult`](../apps/electron/src/main/kernelHost.ts) 包装 `agentKernelHost.getQuote`。查询成功时返回 `{ ok: true, data }`；抛出的错误则变成带结构化代码和消息的 `{ ok: false, error }`。

同一份结果再经预加载桥返回。`fetchQuoteAtom` 在读取报价前先检查 `result.ok`。当 `ok` 为 false 时，它把 `result.error.message` 记录到报价缓存上；对于有样例数据的证券，界面可能显示样例价格，而不是实时价格。[离线报价测试](../packages/ui/src/atoms/quoteAtoms.test.ts)覆盖了成功写入缓存和这条错误路径。
