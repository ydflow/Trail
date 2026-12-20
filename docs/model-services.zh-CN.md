# 研迹模型服务

[返回项目首页](../README.md#接入自己的模型) · [选择协议](#协议和测试) · [排查连接问题](#配置和故障排查)

本文对应[从源码运行](../README.md#从源码运行)的研迹。进入「我的工作台 → 设置 → 模型服务」，初次使用也可以从「连接 AI」进入。Windows 2.0.0 发布包的设置界面不同。

[![模型服务主页。上方是默认模型，中间可管理已添加的供应商，下方有八个预设。](screenshots/model-services-2026-12-20/model-services.png)](screenshots/model-services-2026-12-20/model-services.png)

*本页使用隔离工作台和本机模拟网关实拍。请填写自己的服务地址和密钥，图中的地址只在测试期间有效。*

## 获取和切换模型

1. 在「从预设添加」中选择供应商，或点「添加供应商」粘贴 Base URL 和 API Key。可以粘贴完整的对话接口地址。
2. 点「获取模型」或在密钥框按 Enter，只查询模型目录。可以输入名称、模型 ID 或多个用空格分隔的关键词。「全选结果」和「取消选择结果」只影响匹配项，其他已选模型会保留。
3. 勾选模型并指定默认模型，点「保存并使用」。如果已有默认模型，新增供应商时可以选「保留当前默认模型」并点「仅保存」。
4. 点击已添加供应商卡片中的模型即可切换默认模型。也可以打开助手或设置顶部的模型菜单，直接输入供应商名和模型名，用上下方向键选择，按 Enter 确认。选择会在本机保存。

[![按模型名或 ID 筛选，勾选常用模型，在窗口底部指定默认模型](screenshots/model-services-2026-12-20/narrow-editor.png)](screenshots/model-services-2026-12-20/narrow-editor.png)

### 找不到想用的模型

没有模型目录时，点「手动添加」，用逗号或换行分隔模型 ID，再点「加入已选」。向量、重排和媒体模型默认不列在对话候选中。

刷新时会保留已选模型及其别名和参数。供应商未返回的已选模型会标记为「目录外」，可以单独测试其可用性。批量测试后，点「只看失败」可查看需要排查的模型。

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="screenshots/model-services-2026-12-20/manual.png"><img src="screenshots/model-services-2026-12-20/manual.png" alt="手动加入模型后只看已选模型，保留当前默认模型" /></a>
      <br /><strong>服务不提供目录</strong><br />手动加入模型 ID，点「仅保存」可保留原来的默认模型。
    </td>
    <td width="50%" valign="top">
      <a href="screenshots/model-services-2026-12-20/unlisted.png"><img src="screenshots/model-services-2026-12-20/unlisted.png" alt="供应商未返回的模型旁出现目录外标记" /></a>
      <br /><strong>刷新后少了一个模型</strong><br />先核对名称和权限，确认不再需要时再取消勾选。
    </td>
  </tr>
</table>

有未保存的更改时，按 Esc 或关闭编辑窗口会先询问是否放弃。点「继续编辑」可保留本次填写的内容。

## 协议和测试

| 协议 | 常见地址结尾 | 对话接口 |
| --- | --- | --- |
| OpenAI 兼容 | /v1 | /chat/completions |
| OpenAI Responses | /v1 | /responses |
| Anthropic Messages | 服务根地址 | /v1/messages |
| Gemini | /v1beta | /models/{模型 ID} 后接生成方法 |

自动模式根据地址和目录给出建议。同一份目录可能对应多种对话协议。可以手动选择，或选好模型后点「检测协议」。确认后会用一个模型向四种接口各发送一次短请求。「测试已选」按模型逐个发送一次短请求，可停止后续测试。测试会产生真实请求，可能计费。测试自定义供应商时只发送固定短提示，不附带研究资料。模型目录可读不代表账号有权调用每个模型。

供应商显示名称可在接入页直接修改。进入「高级设置」后，可以分别设置每个模型的别名、协议、上下文窗口、最大输出长度和推理能力。不同协议的独立地址必须与主地址同源。自定义请求头每行一个，格式为 `X-Project: example`。API Key 使用独立输入框。远程地址须使用 HTTPS，本机回环地址可使用 HTTP。

[![高级设置中的单个模型参数、同源端点和自定义请求头](screenshots/model-services-2026-12-20/advanced.png)](screenshots/model-services-2026-12-20/advanced.png)

## 配置和故障排查

**能获取列表，助手却不能使用模型？** 先检查「我的工作台」是否使用 Pi。若处于本地模式，请按[源码启动步骤](../README.md#从源码运行)用 `pi-runtime` 重启。在未指定运行模式时，Windows 工作台会根据启动时是否设置了 `FINAGENT_PI_COMMAND` 选择 Pi 或本地模式。终端中的配置优先于工作台的 `trail.env`。

未在界面中保存过默认模型时，可用 `FINAGENT_PI_PROVIDER` 和 `FINAGENT_PI_MODEL` 指定已配置的服务名和模型 ID。自定义了 `FINAGENT_PI_ARGS` 时此回退不生效。

- 模型列表和默认选择保存在当前工作台的凭据文件中。API Key 和自定义请求头用 Electron safeStorage 加密。编辑时密钥和请求头留空即保留。切换主机或端口后需重新填写密钥。
- 停用保留配置，重新启用后可以继续使用。确认移除会删除该自定义供应商和它的密钥。助手或研究正在运行时，请等任务结束再切换模型或修改连接。
- 如果默认的内置模型缺少密钥，点「补充密钥」即可直接填写。要从同一供应商新建一组独立配置，请使用「从预设添加」。
- 如果启动配置指向已移除的供应商，Pi 会先启动，研迹会提示重新接入或选择其他模型。保存新的默认选择后，它优先于旧的启动默认值。默认模型不可用时，研迹会拦住发送。
- HTTP 401 或 403 请核对密钥和模型权限。404 或 405 请检查协议和路径，也可以手动添加模型。429 请检查限流和账户额度。
- 研究复核沿用所选供应商和协议，仍然需要单次授权，按角色发送获准使用的资料。更换模型、地址或请求头后，旧研究计划需重新核对。

## 开发验证和来源

按[源码运行说明](../README.md#从源码运行)完成桌面构建后，在仓库根目录运行以下命令。

```powershell
bun run --cwd apps/electron build:extension
bun run --cwd apps/electron test:model-services
```

[桌面测试](../apps/electron/e2e/model-services.mjs)创建临时工作台，使用真实 Electron、Pi 和本地模拟网关验证四种协议。[查看截图记录](screenshots/README.md#model-services)。开发版需要可用的 Bun 和 Pi CLI，首次启动 bunx 可能需要下载运行依赖。可设置 `TRAIL_TEST_OUTPUT` 指定本机验收截图目录。

部分实现移植自 [yetone/magpie 的 93e105c](https://github.com/yetone/magpie/tree/93e105cf760ae695c3791bab0b55cc9e8aff2643)。地址处理和协议检测参考 `internal/provider/detect.go`，目录查询和分页参考 `internal/catalog/live.go` 与 `internal/catalog/gemini_list.go`，多词搜索复用 `internal/gui/assets/modelfind.js` 的匹配逻辑。研迹在 Electron 主进程用 TypeScript 实现传输和凭据校验，助手继续使用 Pi。随包保留 [Magpie 的 MIT 许可及版权声明](third-party/magpie-LICENSE.txt)。

八个供应商图标选自 [Lobe Icons](https://github.com/lobehub/lobe-icons/tree/master/packages/static-svg) 的 `@lobehub/icons-static-svg@1.107.0`，随应用在本地加载，并附带 [MIT 许可及版权声明](third-party/lobe-icons-LICENSE.txt)。
