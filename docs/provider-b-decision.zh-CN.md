# 研迹为何选择 Massive 作为备用行情源

[English](provider-b-decision.md)

最初的问题很具体。长桥无法返回行情时，研迹能否换一个数据源，仍让用户查清数字来自哪里？当时评估候选方案，桌面端展示与分发的可行性比覆盖多少交易所更重要。研迹因此选择先在美股范围内试用 Massive，由用户提供自己的密钥。具体用途涉及的展示、再分发和署名条件仍需分别确认。

## 这次选择的边界

研迹的 [Massive 适配器](../packages/shared/src/providers/massive/adapter.ts)覆盖美股报价、K 线与公司资料，将结果标为延时。A 股报价、分时图和券商账户余额需要其他数据源。[备用源测试](../packages/shared/src/kernel/quote-provenance-acceptance.test.ts)检查重新打开证据后，能否找到实际提供数据的一方。

[适配器测试](../packages/shared/src/providers/massive/massive.test.ts)使用模拟响应。保存密钥后，访问权限仍待验证。[桌面端](../apps/electron/src/main/kernelHost.ts)的「测试连接」通过适配器查询一笔美股报价。即使成功，其他数据的访问权限和实时行情权限仍需单独核实。
