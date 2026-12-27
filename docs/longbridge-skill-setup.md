# Connect Longbridge to Trail

[中文](longbridge-skill-setup.zh-CN.md)

The offline demo works without a Longbridge account. To use your own account, exit the demo, open **Settings → Connections**, and find Longbridge under **Data sources and brokers**.

1. If the card says **Not installed**, select **Install / Setup**. Install the Longbridge CLI separately, then quit and reopen Trail. If the warning persists, check that Trail can find `longbridge` on its `PATH`.
2. Select **Connect** and authorize the account in your browser. If the browser stays closed, select **Open verification page** on the card.
3. Return to Trail and select **Test Connection**. If authorization expires, select **Reconnect**.

**Permission limited** can mean the account receives delayed quotes for a market. Check the [market permissions](../packages/shared/src/providers/longbridge/health.ts) before treating a quote as current. The [connection card](../packages/ui/src/components/settings/ConnectionCard.tsx) also lets you disconnect.
