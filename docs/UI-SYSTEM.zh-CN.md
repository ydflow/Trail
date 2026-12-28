# 研迹的界面设计

[English](UI-SYSTEM.md)

比较两只证券时，读者需要在数字旁确认标的、期间、来源和数据时效。表格便于逐行比较。单独的卡片适合承载一项可操作的判断。颜色表达涨跌与状态，关键含义同时用文字说明。

## 用真实数据检查可读性

在窄窗口里比较一长一短两个公司名，然后放大文字。当前标的和键盘焦点是否仍然可见？数据源断开时，读者能否分辨空持仓、连接失败和报价缺失？短暂的通知容易错过，恢复入口应留在受影响的数据旁。

配色见[样式变量](../apps/electron/src/renderer/styles/index.css)，控件与流式交互见[共享组件](../packages/ui/src/components/primitives/)和[助手面板测试](../packages/ui/src/components/agent/AgentPanel.test.tsx)。
