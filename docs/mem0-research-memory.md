# 用 Mem0 和 Milvus 保存研迹研究记忆

研迹使用 Mem0 开源自托管服务的 REST API 保存和检索按证券归档的研究笔记。适合保存研究口径和待验证问题，例如「分析这家公司的盈利能力时，优先比较 GAAP 毛利率的同比变化」。此功能默认关闭。

## 用源码版在 Windows 上启动 Milvus

准备好 Bun、uv 和构建完成的 Trail 后，在仓库根目录运行：

```powershell
bun run build:electron
.\start-trail.cmd --milvus
```

首次启动会在当前 Windows 用户目录安装独立的 Python 环境，并下载固定版本的多语种 E5 模型与分词器（合计约 135 MB，有 SHA-256 校验）。随后，研迹使用本机 `127.0.0.1:18881` 的服务。可以在助手里保存「这家公司优先比较经营现金流同比」，新建会话、选回同一证券后再问「我习惯看哪个现金指标？」。首次下载需要联网。笔记与查询在本机生成 384 维向量。Pi 仍按用户选择的聊天模型处理召回的内容。[模型来源](https://huggingface.co/intfloat/multilingual-e5-small/tree/614241f622f53c4eeff9890bdc4f31cfecc418b3)

Milvus Lite 在 `%LOCALAPPDATA%\Trail\milvus-memory\data` 持久化数据，模型位于同级的 `model` 目录。正常退出和重启服务后仍可读回笔记。

**内置服务适合单人使用的可信电脑。** 启动器生成的 `api-key` 用于认证研迹的 HTTP 接口。Milvus Lite 自身还使用一个只监听本机的 gRPC 端口，该端口没有身份认证。同机其他用户或程序可能直接读写底层笔记。多人共用的主机应通过下方的「连接已有的 Mem0 服务」连接到启用了数据库身份认证的部署。

单独管理服务可在 PowerShell 运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\milvus-memory\service.ps1 -Action Status
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\milvus-memory\service.ps1 -Action Stop
```

常规启动命令 `start-trail.cmd` 保留原有行为。已有 Mem0 服务的用户也可以使用下方的自定义连接。[Milvus Lite 官方文档](https://milvus.io/docs/milvus_lite.md)

服务运行时，`bun scripts/milvus-memory/smoke.ts` 会以独立的临时测试身份写入两条示例笔记，验证跨语言召回、标的隔离和删除，然后清理该身份的活动笔记。界面删除会撤回活动笔记，Mem0 本地操作历史和已经生成的聊天记录可以保留原文。

## 连接已有的 Mem0 服务

1. 启动 Mem0 自托管服务，配置其数据库、嵌入模型和认证，在服务的管理界面取得 API key。这里对接的是开源服务，示例地址为 `http://127.0.0.1:8888`。[已核对版本的官方部署说明](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/server/README.md)
2. 在启动 Trail 的环境中设置下列变量，或放入源码项目的本地 `.env.local`。将示例值替换为自己的服务地址和密钥。Trail 接受 HTTP 或 HTTPS 的回环地址，填写根地址即可。

   ```dotenv
   TRAIL_MEM0_URL=http://127.0.0.1:8888
   TRAIL_MEM0_API_KEY=<你的本机 Mem0 服务密钥>
   ```

3. 完全退出并重新启动 Trail。打开一只证券，在助手里展开「研究记忆」，输入一条笔记并保存。
4. 新建普通 Pi 助手会话，选中同一证券并询问相关问题，也可以打开面板查看保存的原文。删除条目会使它退出后续 Mem0 检索，已生成的聊天消息和模型会话仍保留当时的内容。移除 `TRAIL_MEM0_URL` 并重启可关闭连接。

## 数据与运行范围

- 用户主动保存笔记时，Trail 写入原文，并使用 Mem0 的 `infer: false`。切换证券或切换 Trail 的用户数据目录会使用不同的 Mem0 用户标识。
- 在普通 Pi 助手里提问时，有当前证券且已配置 Mem0 才会发送检索请求。检索使用本轮问题的前 1,000 个字符，最多返回三条笔记，作为参考资料传给当前聊天模型。后台深度研究、离线评测和本地确定性演示不会触发此检索。服务不可用时，普通聊天仍可继续。
- Mem0 会按自身的配置对笔记和查询生成向量。如果使用远程嵌入模型，相应文本会发送给该提供商。要让这些处理全部留在本机，需要同时配置本地嵌入模型和本地聊天模型。
- 笔记最长 2,000 个字符。面板最多显示本证券的 1,000 条笔记。此接入使用 Mem0 单条写入、按用户查询、语义检索与单条删除接口。[Mem0 服务实现](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/server/main.py)
