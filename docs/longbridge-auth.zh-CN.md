# 长桥为什么采用设备授权

[English](longbridge-auth.md) · [连接步骤](longbridge-skill-setup.zh-CN.md)

用户可在浏览器中完成授权，桌面端无需开启本地回调监听。主进程负责调用 CLI，窗口根据连接状态和各市场权限解释行情延迟。登录成功并不代表所有市场都有实时权限。

[数据源测试](../packages/shared/src/providers/longbridge/longbridge.test.ts)区分登录过期、部分权限和连接异常。[界面导入检查](../packages/ui/src/test/rendererImports.test.ts)限制界面直接引用特权模块。
