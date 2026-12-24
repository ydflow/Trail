# Windows 源码版离线基线

在 Windows x64 使用 Bun 1.4.2、Node 24 和锁文件中的 Electron。仓库根目录执行以下命令。安装依赖和首次获取 Electron 可能需要网络。

```powershell
bun install --frozen-lockfile
bun run --cwd apps/electron test:offline-baseline
bun run --cwd apps/electron test:product-flows
```

两个入口各自构建应用，使用 Playwright 启动隐藏的 Electron 窗口。测试入口单独放在 e2e 下，加载正常编译的主进程、preload 和 renderer。只传必要系统变量，使用新建的临时用户目录、显式的测试环境文件、独立的 HOME 和受限 PATH。主进程拦截 Node 网络和外部进程，Chromium 会话取消网络请求。测试只允许把市场命令送入合成数据脚本，未知请求报错。仅设置 `FINAGENT_DEMO_DATA=1` 仍会尝试真实服务，不能作为隔离方式。

- 基线先用两个回环请求检查拦截。再从界面执行一轮价值研究，断言四个能力、报告、重启和恢复后的内容摘要。截图默认在 `apps/electron/e2e/artifacts/offline`，可用 `TRAIL_TEST_OUTPUT` 指定专用空目录。截图中的证券、行情、财务值、账户与来源均为测试输入，综合器为 local。
- 产品流程验证分栏、研究入口和助手收起状态重启后恢复，检查持仓、筛选结果进入研究后的上下文、推荐策略和原路返回。
- Windows 基线需要系统加密可用。凭证用合成字符串检查同一系统账户加解密。Pi 目录与外部记忆仅放校验文件。测试没有访问真实模型、账户或记忆服务，也不覆盖安装升级和真实中断恢复。

## 备份和回退清单

先退出应用并确认单写入者停止，暂停相关外部服务写入。确认当前构建的实际 `app.getPath('userData')`，记录版本和配置来源，在受限的加密位置制作一致性副本并核对文件数量、相对路径和 SHA-256。不要把任何副本、凭据、会话原文或私有路径提交到 Git。

| 范围 | 备份与恢复时核对 |
| --- | --- |
| 整个用户目录 | `store/` 的会话、消息、运行、研究索引、检查点与报告，`thesis/` 的判断，根目录的提醒、导入组合、自动任务、评测和连接等文件。按业务 ID 核对引用和数量 |
| 设置 | `app-preferences.json`、`onboarding.json`、`skills-state.json` 及 Chromium Local Storage、Preferences 等。保留原有来源和协议，核对语言、主题、分栏 |
| 凭证 | `credentials.json` 依赖 Electron safeStorage 与系统账户。只复制密文，换账户或机器应重新认证。独立管理环境文件、Pi 和行情 CLI 的登录状态，不恢复已撤销的授权 |
| Pi 和外部记忆 | `pi-sessions/` 与配置目录分别管理。Mem0 按用户目录路径与证券分区。换路径时须核对映射。Milvus Lite 的数据目录在 Windows 本地应用数据的 Trail/milvus-memory/data，另核对模型、服务端配置、认证与删除记录。远端服务遵循自身备份流程 |

只在新副本上恢复，明确指定 `FINAGENT_USER_DATA_DIR` 和独立配置。先离线启动相容的旧构建，核对上述清单，确认删除与撤权仍生效后才恢复获准的连接。保留原快照和新版写入的独立副本。恢复失败时退出并隔离失败副本，重新从只读快照开始，禁止旧程序直接打开已升级的数据。
