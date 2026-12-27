# 按证券保存研究笔记

可记录常用研究口径或下次要验证的问题。选中一只证券，展开助手里的「研究记忆」保存笔记。新建普通 Pi 会话后，选回同一证券提问。

## Windows 源码版

准备 Bun 和 uv，在仓库根目录运行以下命令。首次安装需要联网下载 Python 依赖和[本地向量模型](https://huggingface.co/intfloat/multilingual-e5-small/tree/614241f622f53c4eeff9890bdc4f31cfecc418b3)。

```powershell
bun run build:electron
.\start-trail.cmd --milvus
```

内置服务适用于单人使用的可信电脑。HTTP 密钥不能保护底层 Milvus Lite 的本地 gRPC 端口。多人共用主机请选用有数据库认证的独立部署。备份和迁移前，先在 PowerShell 查看状态并正常停止服务，保留 `%LOCALAPPDATA%\Trail\milvus-memory\data`。

```powershell
.\scripts\milvus-memory\service.ps1 -Action Status
.\scripts\milvus-memory\service.ps1 -Action Stop
```

## 已有 Mem0 服务

按[自托管说明](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/server/README.md)配置数据库、嵌入模型和认证。将回环根地址填入启动环境的 `TRAIL_MEM0_URL`，将密钥填入 `TRAIL_MEM0_API_KEY`，完全退出后重启。停用时移除这两个变量并以普通方式启动。

## 数据边界

当前聊天模型可以收到检索出的笔记。远程嵌入服务也可能收到问题和笔记。若需数据留在本机，请同时使用本地嵌入与本地聊天模型。删除活动笔记后，已有聊天和 Mem0 操作历史仍可能保留原文。
