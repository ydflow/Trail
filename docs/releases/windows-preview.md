# Windows x64 内部预验收

在干净的独立克隆内使用 Node 24 和 Bun 1.4.2。按锁文件安装，确保没有本地环境文件、凭证或用过的输出目录。构建机须有 Electron 和 electron-builder 对应的 Windows 工具，首次下载可能需要网络。

```powershell
bun install --frozen-lockfile
bun run build
bun run --cwd apps/electron build:extension
node scripts/package-windows.cjs --preview
```

`dist/windows-v2.0.0-internal.1` 下包含 x64 安装版和便携版。使用 `--publish never`，没有自动更新。发布版命令不变。预验收使用独立的 Trail Preview 应用标识，不覆盖旧版。默认使用当前用户漫游目录中的 `Trail Preview\profile-v2`，两个包共用。设置 `TRAIL_PREVIEW_ROOT` 可选择另一处本机父目录。禁止把旧档案直接放进去。旧版的 `FINAGENT_USER_DATA_DIR`、环境文件和演示开关不用于预验收。

安装时选择空目录。测试接收安装后或 win-unpacked 中的实际 EXE。指定完整路径，在仓库根目录执行下列命令。它从仓库外启动，使用独立临时目录、本地运行时、空配置和隔离的命令搜索路径，无需行情或模型凭证。检查运行版本、技能、工具、会话问答和二次启动。失败返回非零，退出仅关闭本次启动的应用。便携自解压器需另测。

```powershell
bun run --cwd apps/electron test:package-windows "C:\Apps\Trail Preview\Trail Preview.exe"
```

### 运行时

首次仍进入原工作台，可切换新版。原文解析、SQLite 检索、实验室开发集与协方差优化随包提供。实验室从「经验库」选择方法，进入「对照评测」再打开实验室。开发集只供演练。

可选多跳重排需要本机 Python、numpy、onnxruntime、tokenizers 和已获准的模型文件。将 `TRAIL_DECISION_PYTHON` 设为解释器完整路径，`TRAIL_DECISION_DIR` 指向含 tokenizer.json 和 model_quint8_avx2.onnx 的目录。随包的 filings/decisions.py 核对两个文件摘要。缺少依赖时须检查界面降级提示。

预验收默认使用本地助手。仅在已配置并允许使用 Pi 时设置 `TRAIL_PREVIEW_PI=1`，可指定 `FINAGENT_PI_COMMAND` 与 `FINAGENT_PI_ARGS` 或按既有 Bun/Pi 安装流程配置。自定义参数需显式指定 RPC 模式和包内 extensions/finagent/index.js。长桥 CLI 需另行安装并登录。配置额外服务前先确认数据范围和费用。用独立的 `TRAIL_PREVIEW_ENV_FILE` 指向受保护的环境文件来选择专用记忆服务，不把凭证放入安装目录或备份。修改后完全退出再启动。
