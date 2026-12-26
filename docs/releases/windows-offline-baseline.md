# Windows 源码版离线基线

在 Windows x64 使用 Bun 1.4.2、Node 24 和锁文件中的 Electron。仓库根目录执行以下命令。安装依赖和首次获取 Electron 可能需要网络。

```powershell
bun install --frozen-lockfile
bun run --cwd apps/electron test:offline-baseline
bun run --cwd apps/electron test:product-flows
```

隔离入口见 [offline-main](../../apps/electron/e2e/offline-main.mjs)。单设 `FINAGENT_DEMO_DATA=1` 仍可能访问真实服务。验收需要系统加密可用，合成数据不覆盖安装升级、真实中断或外部服务。截图可用 `TRAIL_TEST_OUTPUT` 指向专用空目录。

## 备份和回退清单

先退出应用并确认单写入者停止，暂停相关外部服务写入。确认当前构建的实际 `app.getPath('userData')`，记录版本和配置来源，在受限的加密位置制作一致性副本并核对文件数量、相对路径和 SHA-256。不要把任何副本、凭据、会话原文或私有路径提交到 Git。

| 范围 | 备份与恢复时核对 |
| --- | --- |
| 整个用户目录 | `store/` 的会话、消息、运行、研究索引、检查点与报告，`thesis/` 的判断，根目录的提醒、导入组合、自动任务、评测和连接等文件。按业务 ID 核对引用和数量 |
| 设置 | `app-preferences.json`、`onboarding.json`、`skills-state.json` 及 Chromium Local Storage、Preferences 等。保留原有来源和协议，核对语言、主题、分栏 |
| 凭证 | `credentials.json` 依赖 Electron safeStorage 与系统账户。只复制密文，换账户或机器应重新认证。独立管理环境文件、Pi 和行情 CLI 的登录状态，不恢复已撤销的授权 |
| Pi 和外部记忆 | `pi-sessions/` 与配置目录分别管理。Mem0 按用户目录路径与证券分区。换路径时须核对映射。Milvus Lite 的数据目录在 Windows 本地应用数据的 Trail/milvus-memory/data，另核对模型、服务端配置、认证与删除记录。远端服务遵循自身备份流程 |

只在新副本上恢复，明确指定 `FINAGENT_USER_DATA_DIR` 和独立配置。先离线启动相容的旧构建，核对上述清单，确认删除与撤权仍生效后才恢复获准的连接。保留原快照和新版写入的独立副本。恢复失败时退出并隔离失败副本，重新从只读快照开始，禁止旧程序直接打开已升级的数据。
