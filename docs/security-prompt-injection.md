# 外部资料中的指令如何处理

新闻、公告和抓取的资料可能包含看起来像指令的文字。财经新闻有时也会引用这些说法。出处和原意需要保留，文中的句子不能改变用户授权。

[输入清洗测试](../packages/shared/src/research/sanitize.test.ts)覆盖结构标记、可疑短语和截断。[研究提示测试](../apps/electron/src/main/research-prompts.test.ts)检查外部数据前的信任边界。[合成测试](../packages/shared/src/research/agent-synth.test.ts)覆盖摘要和论点被完全过滤时的本地证据降级。

固定模式便于重放和审查，可能误判正常报道，也可能漏掉新的措辞。[对抗用例](../packages/shared/src/evaluation/datasets/deep-research-gold-v1.ts)只能证明所测场景的行为。
