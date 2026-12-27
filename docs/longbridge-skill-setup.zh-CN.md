# 在研迹中连接长桥

[English](longbridge-skill-setup.md)

离线体验无需长桥账户。要使用自己的账户，先退出离线演示，再打开「设置 → 连接」，在「数据源与券商」下找到长桥。

1. 若显示「未安装」，点击「安装 / 设置」。单独安装长桥 CLI 后，完全退出并重新启动研迹。若仍提示未安装，检查研迹启动环境的 `PATH` 中能否找到 `longbridge`。
2. 点击「连接」，在浏览器中完成账户授权。如果浏览器没有自动打开，点击卡片上的「打开验证页面」。
3. 回到研迹，点击「测试连接」。若授权过期，点击「重新连接」。

「权限受限」可能表示某个市场仅提供延时行情。判断报价时效前，先核对账户的[市场权限](../packages/shared/src/providers/longbridge/health.ts)。如需退出账户，在[连接卡片](../packages/ui/src/components/settings/ConnectionCard.tsx)上点击「断开」。
