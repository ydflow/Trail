# 为什么引用绑定到工具调用

回答生成时已经有工具调用 ID，持久化的证据信封 ID 还未生成。行内引用和数据块共用调用 ID，来源检查器再关联保存的证据。这样，读者可以在回答完成后回查同一笔数据。无法解析的标记不能作为已核验来源。

[核心类型测试](../packages/core/src/citations.test.ts)和[界面解析测试](../packages/ui/src/lib/citations.test.ts)覆盖这两处边界。外部材料中可能夹有指令，隔离它们的取舍见[威胁模型](security-prompt-injection.md)，研究提示中的规则见[回归测试](../apps/electron/src/main/research-prompts.test.ts)。原验收条件和局限见[审查记录](review-citations-and-injection-defense.md)。
