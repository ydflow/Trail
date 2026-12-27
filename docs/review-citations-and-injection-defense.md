# 引用和外部内容审查

2026-09-12 的原评审记录了 1,392 个测试通过。当时缺少真实网页和金融接口联合验收，不能据此判断来源是否支持每一项结论。

[消息重载与双语标签](../scripts/contracts/citations.test.ts)、[来源交互](../packages/ui/src/components/chat/SourceInspector.test.tsx)和[持仓脱敏](../packages/pi-extension/src/privacy.test.ts)覆盖引用的生成和展示。来源编号指向一次工具调用，一次调用可能返回多篇报道。

外部文字可能影响模型判断。[清洗用例](../packages/shared/src/research/sanitize.test.ts)和[离线对照](../packages/shared/src/research/runner.test.ts)只能检验已知输入。研究合成阶段有[工具隔离](../packages/pi-extension/src/research-synthesis-guard.test.ts)，普通助手回合仍可用工具。其余限制见[威胁模型](security-prompt-injection.md)。
