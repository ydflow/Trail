# Longbridge data in Trail

## Checking a quote · 核对报价

Compare the same security and market, for example `600519.SH`. Check the [accepted symbol format](../packages/longbridge-tools/src/validator.ts) if a lookup fails. A valid symbol alone cannot establish whether an account has [real-time access](longbridge-skill-setup.md).

When comparing raw output with the screen, a change ratio of `0.015` corresponds to **1.5%**. If the exchange timestamp is missing, the time Trail received the reply cannot establish when the trade occurred. The [quote parser](../packages/longbridge-tools/src/parser.ts) and [parser tests](../packages/longbridge-tools/src/parser.test.ts) show how Trail handles these cases.

## Checking other responses · 核对其他数据

The [recorded examples](../packages/longbridge-tools/src/testing/fixtures/) pair each response with the command that produced it. Use the [public API](../packages/longbridge-tools/src/index.ts) to check what Trail exposes and the [error types](../packages/longbridge-tools/src/errors.ts) to interpret failures.
