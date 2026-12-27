# 研迹发布验收

[English](release-gates.md)

任一发布检查失败，候选版本就应暂停发布。验收结论仅适用于受测平台和构建。核对交付文件时，需要确认版本、通道、源码提交和校验值与验收记录一致。

## 自动检查覆盖什么

**macOS**　[本地发布检查](../scripts/release-check.mjs)和[标签触发的工作流](../.github/workflows/release.yml)均包含[全新安装](../apps/electron/e2e/fresh-install.mjs)和[产品流程测试](../apps/electron/e2e/v5.mjs)。全新安装测试会跳过账户配置。内部构建也可能出现在发布页。公开测试版和稳定版需要确认签名与公证结果，工作流会按凭据是否齐全选择标签，仅凭标签无法确认结果。

**Windows x64**　当前正式版为 2.0.3。[发布页](https://github.com/ydflow/Trail/releases/tag/v2.0.3-windows)提供安装版、便携版和校验文件，两种程序均未签名。构建时按[发布记录中的步骤](releases/v2.0.3-windows.md#从标签构建)操作，其中使用 [Windows 打包脚本](../scripts/package-windows.cjs)。随后在同一份源码的根目录运行[离线冒烟测试](../apps/electron/e2e/windows-package-smoke.mjs)，路径也可以换成安装后的 `Trail 2.exe`。

```powershell
node apps/electron/e2e/windows-package-smoke.mjs "dist/windows-v2.0.3/win-unpacked/Trail 2.exe"
```

- **已覆盖**　脚本使用临时档案启动应用两次，检查版本、正式版通道、档案位置、离线示例页和模型列表。第二次启动时退出示例，在研迹助手中填入一条研究指令，不发送。
- **仍待验证**　随包技能和工具、离线问答由 [#56](https://github.com/ydflow/Trail/issues/56) 跟踪。打开示例中的来源、安装与升级、便携版和真实账户需要单独验证。

[2.0.2](releases/v2.0.2-windows.md)、[2.0.1](releases/v2.0.1-windows.md)、[2.0.0](releases/v2.0.0-windows.md)、[2.0.0 Beta 1](releases/v2.0.0-beta.1-windows.md)、[0.4.0-beta.3](releases/v0.4.0-beta.3-windows.md) 和 [0.4.0-beta.2](releases/v0.4.0-beta.2-windows.md) 的发布记录为历史资料，仅适用于对应版本。

## 哪些情况需要暂停发布

- 离开源码仓库、使用全新档案时无法进入工作台，出现白屏、打包资源缺失，或[切换技能开关](../apps/electron/e2e/skills-interactions.mjs)等关键操作失败却没有提示。
- 连接状态与实际访问结果矛盾，授权过期后无法重连，或用户无法分辨延时和实时行情。
- 持仓名称乱码、币种或盈亏错误。重启后丢失已保存的连接、会话、研究报告、投资论点或技能设置。
- 日志、诊断导出或交付文件泄露凭据。
