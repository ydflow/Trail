# 源码启动与排查手册

[返回源码运行说明](../README.md#从源码运行) · [模型服务](model-services.zh-CN.md) · [连接长桥](longbridge-skill-setup.zh-CN.md)

安装和构建步骤以 [README](../README.md#从源码运行)为准。本页说明启动后遇到问题时先查什么、怎样恢复、看到什么才算恢复。

> **排查时保留档案。** 不要用删除档案目录的方式排障。怀疑档案有问题时，先完全退出应用并备份原目录，再用[隔离档案](#用隔离档案启动)对照。

## 实测范围

| 平台 | 版本 | 实际执行 | 结果 |
| --- | --- | --- | --- |
| Linux x64 | Ubuntu 24.04.5、Node.js 24.24.0、Bun 1.4.2、Chromium 159，提交 `179f982` | 新克隆的仓库和空的用户目录，执行[浏览器预览](#在浏览器里预览离线案例)中的命令 | 界面预览通过。安装（依赖取自本机缓存）和构建均成功，断网时能打开离线案例，提问后返回 3 条依据。**Electron 窗口未验证** |
| Windows x64 | 未验证 | 无 | **未验证**。步骤按启动脚本和代码整理。[PR 检查](../.github/workflows/pr.yml)配置了 `windows-latest` 上的源码启动测试，结果以各次运行记录为准 |
| macOS | 未验证 | 无 | **未验证**。命令按代码整理 |

模型服务、Tushare 和长桥均未使用真实账号测试，相关步骤按界面文案和代码整理。在其他环境跑通后，欢迎按[测试报告要求](../CONTRIBUTING.md#5-测试与-ci)补充版本、命令和结果。

## 先确认打开的是哪个入口

| 入口 | 启动方式 | 档案位置 | 助手运行方式 |
| --- | --- | --- | --- |
| 源码版 · 宣传演示 | `.\start-trail.cmd --trail-showcase` | `%LOCALAPPDATA%\研迹2.0-宣传演示` | 固定为 local |
| 源码版 · 我的工作台 | `.\start-trail.cmd --workspace` | `%LOCALAPPDATA%\研迹2.0` | 由 `FINAGENT_AGENT_PROVIDER` 决定 |
| Windows 安装版和便携版 | 开始菜单的 **Trail 2** 或便携版程序 | `%APPDATA%\Trail 2\profile-v2` | 固定为 Pi，随包提供 |
| macOS、Linux 源码版 | [直接启动 Electron](#用隔离档案启动) | `FINAGENT_USER_DATA_DIR` 指定的目录 | 由 `FINAGENT_AGENT_PROVIDER` 决定 |

源码版和安装版的档案、模型与行情设置互不相通。在一处配置后，另一处仍需单独配置。

- **local（本地模式）**　助手按本机规则回答，不调用模型。仍可保存供应商和获取模型目录。
- **Pi**　助手调用你配置的模型。源码版默认用 `bunx` 启动 Pi，首次运行可能联网下载。

「我的工作台」没有设置 `FINAGENT_AGENT_PROVIDER` 时，启动前的环境变量中有 `FINAGENT_PI_COMMAND` 就使用 Pi，否则使用 local。没有设置该变量时，`start-trail.cmd` 会查找 `%APPDATA%\npm\node_modules\bun\bin\bunx.exe`，找到后自动填入。`FINAGENT_PI_COMMAND` 只写在 `trail.env` 中不会切换到 Pi，还需要写入 `FINAGENT_AGENT_PROVIDER=pi-runtime`。

### 哪些设置可以跳过

| 目的 | 需要的设置 | 示例占位值 |
| --- | --- | --- |
| 浏览内置案例 | 全部跳过。公司名称是真实的，行情、财务数字和研究记录均为虚构 | 无 |
| 让助手调用模型 | Pi 和一个模型供应商 | Base URL `https://api.example.com/v1`，API Key `your-api-key` |
| 查看沪深日线 | Tushare Token | `your-tushare-token` |
| 查看长桥行情或账户 | 长桥 CLI 和授权 | 无，在浏览器中授权 |

Langfuse、研究记忆和本机 MiniLM 都是可选项，启动时可以跳过。密钥只在界面中填写，不要写进仓库、截图或 Issue。

## 跑通一条启动路径

### 用隔离档案启动

先按 [README](../README.md#从源码运行)完成安装和构建，macOS 和 Linux 的构建命令是 `TRAIL_DESK_V2=1 bun run build`。以下命令使用新的空目录，不读取也不改动原有档案。

Windows 在新的 PowerShell 窗口中从仓库根目录运行，结束后关闭该窗口即可恢复原来的环境变量。

```powershell
$env:LOCALAPPDATA = Join-Path $env:TEMP ('trail-check-' + [guid]::NewGuid())
$env:FINAGENT_AGENT_PROVIDER = 'local'
.\start-trail.cmd --workspace
```

macOS 和 Linux 在仓库根目录运行。把末尾的 `--trail-showcase` 换成 `--trail-workspace` 可进入「我的工作台」。

```bash
node apps/electron/node_modules/electron/install.js
test_dir=$(mktemp -d)
FINAGENT_FORCE_PROD_LOAD=1 FINAGENT_AGENT_PROVIDER=local \
FINAGENT_USER_DATA_DIR="$test_dir" FINAGENT_ENV_FILE="$test_dir/trail.env" \
node apps/electron/node_modules/electron/cli.js apps/electron/src/main/index.js --trail-showcase
```

**成功标志**　「我的工作台」显示「今天想研究哪家公司？」。宣传演示显示「今日关注」，点「当时漏看了什么证据？」后，回答带有可点击的编号。

### 在浏览器里预览离线案例

只检查界面时可以不装 Electron。以下命令已在 Linux 上实测。

```bash
bun install --frozen-lockfile
TRAIL_DESK_V2=1 bun run build
TRAIL_DESK_V2=1 bun run dev
```

用浏览器的新用户或无痕窗口打开 `http://localhost:5173/#showcase`，成功标志与宣传演示相同。浏览器没有 Electron 主进程，打开 `#workspace` 会提示无法读取研究档案，也不能连接模型和行情。这些功能需要在 Electron 窗口中检查。

## 空白页

1. **看打开方式。** 直接启动 Electron 且没有设置 `FINAGENT_FORCE_PROD_LOAD=1` 时，窗口会访问 `http://localhost:5173`。开发服务器没有运行，页面就是空白。`start-trail.cmd` 已设置此变量。
2. **看文件地址。** 用浏览器直接打开 `dist/renderer/index.html` 也是空白，因为浏览器会拦截本地脚本。
3. **看旧窗口。** 同一档案只运行一个实例，再次启动会回到已打开的窗口。更新代码后先完全退出。
4. **看构建结果。** 按[缺少构建产物](#缺少构建产物)核对四个文件。
5. **看首条报错。** 按[下面的命令](#用开发服务器查看报错)启动，开发者工具会自动打开。记录 Console 中的第一条红色报错。

### 用开发服务器查看报错

`start-trail.cmd` 固定加载构建结果，不会打开开发者工具，所以这里直接启动 Electron。先完成构建并运行 `node apps/electron/node_modules/electron/install.js`，再打开两个新终端，都进入仓库根目录，不要设置 `FINAGENT_FORCE_PROD_LOAD`。

Windows 在第一个 PowerShell 窗口中启动开发服务器。

```powershell
$env:TRAIL_DESK_V2 = '1'
bun run dev
```

在第二个 PowerShell 窗口中用隔离档案启动 Electron。

```powershell
$testDir = Join-Path $env:TEMP ('trail-check-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $testDir | Out-Null
$env:FINAGENT_USER_DATA_DIR = $testDir
$env:FINAGENT_ENV_FILE = Join-Path $testDir 'trail.env'
$env:FINAGENT_AGENT_PROVIDER = 'local'
$env:FINAGENT_OPEN_DEVTOOLS = '1'
node apps/electron/node_modules/electron/cli.js apps/electron/src/main/index.js --trail-workspace
```

macOS 和 Linux 在第一个终端运行 `TRAIL_DESK_V2=1 bun run dev`，在第二个终端运行以下命令。

```bash
test_dir=$(mktemp -d)
FINAGENT_OPEN_DEVTOOLS=1 FINAGENT_AGENT_PROVIDER=local \
FINAGENT_USER_DATA_DIR="$test_dir" FINAGENT_ENV_FILE="$test_dir/trail.env" \
node apps/electron/node_modules/electron/cli.js apps/electron/src/main/index.js --trail-workspace
```

### 恢复与确认

**恢复方法**　使用构建结果时设置 `FINAGENT_FORCE_PROD_LOAD=1`，`start-trail.cmd` 已包含此设置。使用开发服务器时，先带 `TRAIL_DESK_V2=1` 运行 `bun run dev`。漏设 `TRAIL_DESK_V2` 会打开经典界面，不会出现上文的首页内容。提示 `Port 5173 is already in use` 时，先关闭之前的开发服务器。只有某个区域显示「出了点问题」时，点「重试」或「打开诊断」。

**成功标志**　出现上文的首页内容，Console 没有新的红色报错。隔离档案正常而原档案仍空白时，保留原目录并提交 Issue。

## 缺少构建产物

双击 `start-trail.cmd` 时窗口可能一闪而过。请在 PowerShell 中运行，以便看到提示。

| 提示 | 原因 | 恢复方法 |
| --- | --- | --- |
| `Run bun.cmd run build:electron first.` | 没有 `dist/renderer/index.html` | 执行下方的完整构建。只运行提示中的命令且未设置 `TRAIL_DESK_V2`，启动器仍会报错 |
| 「研迹 2.0 启动失败」，请先构建研迹 2.0 | 四个文件中至少缺一个。漏设 `TRAIL_DESK_V2=1` 时会缺少 `desk-preview.json` | 设置变量后重新构建 |
| `Run bun install --frozen-lockfile first.` | 没有 Electron 程序。`bun install` 不会下载它 | 安装依赖后运行 `node apps/electron/node_modules/electron/install.js` |
| `Electron failed to install correctly` | Electron 下载失败 | 检查网络和代理，再运行上一行的 `install.js` |

在仓库根目录核对这四个文件。PowerShell 中应显示四个 `True`。

```powershell
Test-Path apps/electron/src/main/index.js, apps/electron/src/preload/index.cjs, apps/electron/dist/renderer/index.html, apps/electron/dist/renderer/desk-preview.json
```

macOS 和 Linux 运行以下命令。

```bash
ls apps/electron/src/main/index.js apps/electron/src/preload/index.cjs apps/electron/dist/renderer/index.html apps/electron/dist/renderer/desk-preview.json
```

PowerShell 中的完整构建命令如下。macOS 和 Linux 使用 `TRAIL_DESK_V2=1 bun run build`。

```powershell
$env:TRAIL_DESK_V2 = '1'
bun run build
```

**成功标志**　四个文件都存在，运行 `.\start-trail.cmd` 后出现「选择启动方式」。重新构建只更新仓库里的文件，不会改动用户档案。

## 模型无法连接

1. **看入口。** 顶部显示「离线演示」时，助手只回答内置案例。Windows 的「宣传演示」固定使用 local，退出离线演示后仍不能调用模型，需要重新启动并选择「我的工作台」。已在「我的工作台」中时，点「离线演示」→「退出离线演示」。
2. **看运行方式。** 打开「设置 → 诊断」，查看「Agent 运行时」中的「提供方」。显示 `local` 时，「模型服务」也会提示「模型运行环境未就绪」，点「重启 Pi」没有作用。退出应用，在 `%LOCALAPPDATA%\研迹2.0\trail.env` 中写入下面一行后重启。macOS 和 Linux 修改启动命令中的同名变量。终端里的变量优先于文件。

   ```dotenv
   FINAGENT_AGENT_PROVIDER=pi-runtime
   ```

3. **看 Pi。** 提供方是 `pi-runtime` 但仍提示「模型运行环境未就绪」时，点「重启 Pi」。没有恢复时，在诊断页的「Pi 运行时」查看「命令」和「上次退出」，并在终端运行 `bunx --version`。找不到命令时，用 `FINAGENT_PI_COMMAND` 指定 `bunx` 的完整路径。
4. **看模型目录。** 点「获取模型」，按提示处理。

   | 提示 | 先检查 |
   | --- | --- |
   | 鉴权失败 | API Key 和模型权限 |
   | 连接失败 | Base URL、网络、代理和证书 |
   | 已达请求限制或额度不足 | 限流和账户额度 |
   | 服务未提供模型列表 | 地址是否正确，或手动添加模型 ID |

5. **看单个模型。** 目录正常但对话失败时，选中模型后点「测试已选」。该操作可能计费。协议和状态码见[模型服务排查](model-services.zh-CN.md#配置和故障排查)。

**成功标志**　「设置 → 通用」的「运行环境」显示 Pi Runtime，「测试已选」显示「测试通过」，助手能用默认模型回答一个简短问题。

## 行情源异常

1. **看数据来源。** 点研究台右上角的来源标签。「离线演示」中的价格是虚构的。「本地资料」表示还没有取得行情。「上次行情」表示刷新失败，显示的是之前的报价。
2. **看由谁提供。** 启用 Tushare 后，沪深 A 股行情由它提供，权限不足时不会自动改用其他来源。其他市场使用长桥等来源。
3. **检查 Tushare。** 打开「设置 → 连接 → Tushare Pro」。保存或替换 Token 后连接会停用，需要点「测试并启用」。

   | 提示 | 恢复方法 |
   | --- | --- |
   | 认证失败 | 更新 Token，再次测试 |
   | 没有此数据的访问权限 | 在 Tushare 核对接口权限和积分 |
   | 已达到请求频率上限 | 稍后重试，避免连续刷新 |
   | 暂时无法连接 | 检查网络和代理 |

4. **检查长桥。** 按卡片上的「未安装」「授权已过期」「权限受限」或「连接异常」处理，见[连接长桥](longbridge-skill-setup.zh-CN.md)。安装 CLI 或修改 `PATH` 后，需要完全退出并重新启动。
5. **区分缺少数据和故障。** Tushare 只提供日线收盘数据，没有分时行情属于正常情况。

**成功标志**　Tushare 显示「连接成功」和 600519.SH 的收盘价，来源标签变为「日线快照」。长桥卡片显示「已连接」，来源标签变为「行情已连接」或「部分行情已连接」。

## 从小改动到对应测试

以修改 `trail.env` 的读取规则为例。

1. 选一个无人跟进的 Issue，按[认领说明](../CONTRIBUTING.md#1-开始开发前)评论 `/claim`，写明范围。
2. 在 [loadEnv.test.ts](../apps/electron/src/main/loadEnv.test.ts) 中加入能复现问题的用例，先确认它失败。
3. 修改 [loadEnv.ts](../apps/electron/src/main/loadEnv.ts)，再运行对应测试和类型检查。

   ```bash
   bun test --isolate apps/electron/src/main/loadEnv.test.ts
   bun run --cwd apps/electron typecheck
   ```

4. 按[测试报告要求](../CONTRIBUTING.md#5-测试与-ci)和 [PR 模板](../.github/pull_request_template.md)写明系统、Bun 版本、命令和通过数量。没有验证的平台直接写「未验证」。

其他改动可从同目录的 `*.test.ts` 找起，例如 [modelApi.test.ts](../apps/electron/src/main/modelApi.test.ts) 对应模型连接，[transport.test.ts](../packages/shared/src/providers/tushare/transport.test.ts) 对应 Tushare 报错。

## 尚待验证

- Windows x64 上的源码启动、两个启动入口、PowerShell 隔离档案和开发服务器启动命令。
- macOS 上的安装、构建和 Electron 启动。
- Linux 上的 Electron 窗口。
- 使用真实账号时的模型、Tushare 和长桥恢复过程。

提交 Issue 前，可在「设置 → 诊断」点「复制摘要」。分享前删除其中的本机路径和账户信息。
