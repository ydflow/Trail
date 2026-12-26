# 研迹发布验收

[English](release-gates.md)

任一发布检查失败，候选版本就应暂停发布。验收结论仅适用于受测平台和构建。核对交付文件时，需要确认版本、通道、源码提交和校验值与验收记录一致。

## 自动检查覆盖什么

**macOS**　[本地发布检查](../scripts/release-check.mjs)包含[全新安装](../apps/electron/e2e/fresh-install.mjs)和[产品流程测试](../apps/electron/e2e/v5.mjs)，[标签触发的工作流](../.github/workflows/release.yml)未执行这两项。全新安装测试会跳过账户配置。内部构建也可能出现在发布页。公开测试版和稳定版需要确认签名与公证结果，工作流会按凭据是否齐全选择标签，仅凭标签无法确认结果。

**Windows x64**　[Windows 打包](../scripts/package-windows.cjs)有独立的[离线冒烟测试](../apps/electron/e2e/windows-package-smoke.mjs)，适用于安装或解包后的应用。真实账户的连接需要单独验证。[2.0.2 发布记录](releases/v2.0.2-windows.md)注明该版安装程序和便携版均未签名。

## 哪些情况需要暂停发布

- 离开源码仓库、使用全新档案时无法进入工作台，出现白屏、打包资源缺失，或[切换技能开关](../apps/electron/e2e/skills-interactions.mjs)等关键操作失败却没有提示。
- 连接状态与实际访问结果矛盾，授权过期后无法重连，或用户无法分辨延时和实时行情。
- 持仓名称乱码、币种或盈亏错误。重启后丢失已保存的连接、会话、研究报告、投资论点或技能设置。
- 日志、诊断导出或交付文件泄露凭据。
