# 研迹模型服务

[返回项目首页](../README.md#接入自己的模型) · [选择协议](#协议和测试) · [排查连接问题](#配置和故障排查)

本文对应[从源码运行](../README.md#从源码运行)的研迹。进入「我的工作台 → 设置 → 模型服务」，初次使用也可以从「连接 AI」进入。Windows 2.0.0 发布包的设置界面不同。

[![模型服务主页。上方是默认模型，中间可管理已添加的供应商，下方有八个预设。](screenshots/model-services-2026-12-20/model-services.png)](screenshots/model-services-2026-12-20/model-services.png)

*本页使用隔离工作台和本机模拟网关实拍。请填写自己的服务地址和密钥，图中的地址只在测试期间有效。*

## 获取和切换模型

1. 在「从预设添加」中选择供应商，或点「添加供应商」粘贴 Base URL 和 API Key。可以粘贴完整的对话接口地址。
2. 点「获取模型」或在密钥框按 Enter。可用名称、模型 ID 或多个关键词过滤目录。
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

## 协议和测试

| 协议 | 常见地址结尾 | 对话接口 |
| --- | --- | --- |
| OpenAI 兼容 | /v1 | /chat/completions |
| OpenAI Responses | /v1 | /responses |
| Anthropic Messages | 服务根地址 | /v1/messages |
| Gemini | /v1beta | /models/{模型 ID} 后接生成方法 |

自动检测可能产生费用。先核对服务主机，再决定是否确认「检测协议」或「测试已选」。目录可读不代表账号有权使用其中的模型。

在「高级设置」为不同模型调整别名、协议、上下文窗口、输出上限和推理能力。API Key 使用独立输入框。自定义请求头可以填写 `X-Project: example`。

[![高级设置中的单个模型参数、同源端点和自定义请求头](screenshots/model-services-2026-12-20/advanced.png)](screenshots/model-services-2026-12-20/advanced.png)

## 配置和故障排查

**能获取列表，助手却无法使用模型？** 在「我的工作台」确认当前模式。若处于本地模式，请按[源码启动步骤](../README.md#从源码运行)用 `pi-runtime` 重启。

- 编辑时可留空沿用已有密钥。切换主机或端口后需重新填写密钥。
- 需要暂时保留配置时选择「停用」。确认「移除」将同时删除密钥。助手或研究运行期间请等待任务结束再调整连接。
- 如果默认的内置模型缺少密钥，点「补充密钥」即可直接填写。要从同一供应商新建一组独立配置，请使用「从预设添加」。
- 默认模型不可用时，在设置中重新接入服务或改选其他模型。
- HTTP 401 或 403 请核对密钥和模型权限。404 或 405 请检查协议和路径，也可以手动添加模型。429 请检查限流和账户额度。
- 研究复核沿用所选供应商和协议，仍然需要单次授权，按角色发送获准使用的资料。更换模型、地址或请求头后，旧研究计划需重新核对。

## 开发验证和来源

按[源码运行说明](../README.md#从源码运行)完成桌面构建后，在仓库根目录运行以下命令。

```powershell
bun run --cwd apps/electron build:extension
bun run --cwd apps/electron test:model-services
```

[桌面测试](../apps/electron/e2e/model-services.mjs)使用独立的临时工作台和本地模拟网关。[查看截图记录](screenshots/README.md#model-services)。使用已有 Pi 安装时可用 `TRAIL_TEST_PI_CLI` 指向其 `dist/cli.js`，否则首次运行 bunx 可能下载依赖。

部分实现移植自 [yetone/magpie 的 93e105c](https://github.com/yetone/magpie/tree/93e105cf760ae695c3791bab0b55cc9e8aff2643)。地址处理和协议检测参考 `internal/provider/detect.go`，目录查询和分页参考 `internal/catalog/live.go` 与 `internal/catalog/gemini_list.go`，多词搜索复用 `internal/gui/assets/modelfind.js` 的匹配逻辑。研迹在 Electron 主进程用 TypeScript 实现传输和凭据校验，助手继续使用 Pi。随包保留 [Magpie 的 MIT 许可及版权声明](third-party/magpie-LICENSE.txt)。

八个供应商图标选自 [Lobe Icons](https://github.com/lobehub/lobe-icons/tree/master/packages/static-svg) 的 `@lobehub/icons-static-svg@1.107.0`，随应用在本地加载，并附带 [MIT 许可及版权声明](third-party/lobe-icons-LICENSE.txt)。
