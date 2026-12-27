# Windows x64 内部预验收

在干净的独立克隆内使用 Node 24 和 Bun 1.4.2。按锁文件安装，确保没有本地环境文件、凭证或用过的输出目录。构建机须有 Electron 和 electron-builder 对应的 Windows 工具，首次下载可能需要网络。

```powershell
bun install --frozen-lockfile
bun run build
bun run --cwd apps/electron build:extension
node scripts/package-windows.cjs --preview
bun scripts/contracts/windows.ts --preview
```

安装前为 Trail Preview 选择空目录。安装版和便携版共用漫游目录中的 `Trail Preview\profile-v2`，可用 `TRAIL_PREVIEW_ROOT` 另选父目录。不要直接放入旧档案。

用安装后或 win-unpacked 中的实际 EXE 做离线验证。便携自解压器需另测。

```powershell
bun run --cwd apps/electron test:package-windows "C:\Apps\Trail Preview\Trail Preview.exe"
```

### 运行时

首次进入原工作台，可切换新版。实验室从「经验库」选择方法，进入「对照评测」后打开。开发集只供演练。

可选多跳重排需要本机 Python、numpy、onnxruntime、tokenizers 和已获准的模型文件。将 `TRAIL_DECISION_PYTHON` 设为解释器完整路径，`TRAIL_DECISION_DIR` 指向含 tokenizer.json 和 model_quint8_avx2.onnx 的目录。

预验收默认使用本地助手。仅在已配置并允许使用 Pi 时设置 `TRAIL_PREVIEW_PI=1`，可指定 `FINAGENT_PI_COMMAND` 与 `FINAGENT_PI_ARGS` 或按既有 Bun/Pi 安装流程配置。自定义参数可用 `bun scripts/contracts/windows.ts --preview-pi` 离线检查。长桥 CLI 需另行安装并登录。配置额外服务前先确认数据范围和费用。用独立的 `TRAIL_PREVIEW_ENV_FILE` 指向受保护的环境文件来选择专用记忆服务，不把凭证放入安装目录或备份。修改后完全退出再启动。

### 从 beta.3 的离线副本演练升级

迁移是独立的本地维护命令，需要本仓库对应版本与已安装依赖的 Bun。只接受确认来自 Windows 0.4.0-beta.3 的已关闭、可信的本机副本。旧版没有统一档案版本号，先从「关于」确认版本，再退出两个程序、停止相关写入、完成待处理的研究，核对旧目录和访问权限。

选择一个与原档互不嵌套、全新、受访问控制的加密目录，预留原档和新版各自的独立快照及工作副本空间。不要使用同步盘、联接点或符号链接。下例中的路径需要换成本机的实际路径。

```powershell
bun scripts/windows-profile.ts upgrade "D:\Test\ClosedBetaCopy" "D:\Test\Transfer" 0.4.0-beta.3
```

- 启动预验收版时仅为本次进程设置 `TRAIL_PREVIEW_ROOT=D:\Test\Transfer`。检查会话、研究、提醒和导入组合。
- 活动副本保留本地偏好、会话与 Pi 历史、已结束的研究和检查点、手工组合、提醒和自动化规则。提醒及自动化规则暂停，连接需重新授权，凭据、浏览器网络状态及未列入迁移范围的文件只存于快照。快照含敏感资料，清单摘要用于检测损坏，没有防篡改签名。
- 首次核对时隔离外部 CLI、环境变量、网络和 Pi 配置。旧版及预验收版可能发现系统已登录的工具。Mem0 按用户目录路径和证券区分分区。外部 Milvus 库需单独维护，不复制到活动档案，不恢复旧分区或已删除笔记。仅在另行授权后连接对应服务。

### 回退到单独的旧版副本

关闭两个程序，确认没有并发写入。在同一工作区执行下列命令。

```powershell
bun scripts/windows-profile.ts rollback "D:\Test\Transfer"
```

仅为本次旧版进程设置 `FINAGENT_USER_DATA_DIR=D:\Test\Transfer\restored-v1`。不要让旧版打开 profile-v2 或直接打开任何快照。新会话、研究、配置和新版结构留在新版目录及 snapshot-v2，不自动回灌。按需通过产品支持的导出格式单独取用，并重新检查权限。

失败时保留原档和所有副本。检查工作区 migration.jsonl、空闲空间、程序占用和版本。中断遗留的 .pending- 目录不作为恢复源。排除故障后用相同输入重试，已发布的快照发生变化时需核对来源并改用新的空工作区。
