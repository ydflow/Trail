import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { getDefaultStore } from 'jotai';
import type { ApiResult } from '@finagent/core';
import type { SupportedLocale } from '@finagent/i18n';
import {
  fallbackClient,
  FinagentClientProvider,
  type FinagentClient,
} from '../../client';
import type { ConnectionEntry } from '../../client/connections';
import { installHappyDom } from '../../test/setupHappyDom';
import { initI18nForSettingsTests } from '../../test/i18nSettings';
import { withI18n } from '../../test/i18n';
import { ConnectionsCenter } from './ConnectionsCenter';
import { commandPaletteOpenAtom } from '../../atoms/commandPaletteAtoms';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  initI18nForSettingsTests();
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

const ENTRY: ConnectionEntry = {
  providerId: 'longbridge',
  kind: 'broker-account',
  name: 'Longbridge',
  status: 'connected',
  health: { status: 'connected', lastCheck: 123 },
  coverage: {
    providerId: 'longbridge',
    capabilities: ['market.quote', 'portfolio.summary'],
    markets: [{ id: 'US', name: 'United States' }],
  },
  configurable: false,
  configured: false,
  hasAccount: true,
  accountLabel: 'US Margin (D123)',
  error: null,
};

function clientWith(overrides: Partial<FinagentClient['connections']> = {}): FinagentClient {
  return {
    ...fallbackClient,
    connections: {
      list: async () => ({ ok: true, data: [ENTRY] }),
      connect: async () => ({ ok: true, data: { status: 'connecting', verificationUrl: 'https://v' } }),
      cancelConnect: async () => ({ ok: true, data: undefined }),
      disconnect: async () => ({ ok: true, data: null }),
      test: async () => ({ ok: true, data: { status: 'connected', lastCheck: Date.now() } }),
      setConfig: async () => ({ ok: true, data: ENTRY }),
      coverage: async () => ({ ok: true, data: [ENTRY.coverage!] }),
      onChanged: () => () => undefined,
      ...overrides,
    },
  };
}

async function render(client: FinagentClient, locale?: SupportedLocale) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const content = (
    <FinagentClientProvider client={client}>
      <ConnectionsCenter />
    </FinagentClientProvider>
  );
  await act(async () => {
    root.render(locale ? withI18n(content, locale) : content);
  });
  return { container, root };
}

describe('Tushare Pro settings', () => {
  const ok = <T,>(data: T) => ({ ok: true as const, data });
  const stocks = { updatedAt: Date.UTC(2026, 8, 30), items: [{ symbol: '600519.SH', name: '贵州茅台' }] };
  type SettingsChannel = Omit<NonNullable<FinagentClient['tushare']>, 'financials' | 'moneyflow'>;
  async function mount(channel: SettingsChannel, locale: SupportedLocale) {
    const unexpected = async () => { throw new Error('Unexpected data request'); };
    const tushare = { ...channel, financials: unexpected, moneyflow: unexpected };
    const { container, root } = await render({ ...clientWith(), tushare }, locale);
    const get = (id: string) => container.querySelector<HTMLInputElement>(`[data-testid="tushare-${id}"]`)!;
    return {
      get, click: (id: string) => act(async () => { get(id).click(); }),
      cleanup: async () => { await act(async () => root.unmount()); container.remove(); },
    };
  }

  it('requires opt-in after each token change and only queries on explicit test and refresh', async () => {
    const queries: string[] = [];
    const writes: (string | null)[] = [];
    const quote = {
      symbol: '600519.SH', lastPrice: 123.45, change: 1, changePercent: 1, volume: 100,
      high: 124, low: 122, open: 123, prevClose: 122.45, timestamp: Date.UTC(2026, 8, 30, 16, 30) / 1000,
    };
    const ui = await mount({
      status: async () => ok({ enabled: false, configured: false }),
      setEnabled: async enabled => ok({ enabled, configured: true }),
      setToken: async token => {
        writes.push(token);
        return ok({ enabled: false, configured: !!token });
      },
      stocks: async refresh => {
        if (refresh) queries.push('refresh');
        return ok(refresh ? stocks : { updatedAt: null, items: [] });
      },
      test: async () => {
        queries.push('test');
        return ok(quote);
      },
      testAndEnable: async () => {
        queries.push('activate');
        return ok({ status: { configured: true, enabled: true }, quote });
      },
    }, 'zh-CN');
    try {
      const field = ui.get('token');
      expect(field.type).toBe('password');
      expect(ui.get('settings').textContent).toContain('api.tushare.pro');
      expect(ui.get('settings-toggle').disabled).toBe(true);
      await ui.click('save');
      expect(writes).toEqual([]);
      field.value = ' test-token ';
      await ui.click('save');
      expect(field.value).toBe('');
      expect(ui.get('settings-toggle').getAttribute('aria-checked')).toBe('false');
      expect(ui.get('test').textContent).toBe('测试并启用');
      expect(ui.get('test').disabled).toBe(false);
      expect(ui.get('catalog-refresh').disabled).toBe(true);
      await ui.click('settings-toggle');
      expect(queries).toEqual([]);
      await ui.click('test');
      expect(ui.get('settings').textContent).toContain('123.45');
      expect(ui.get('settings').textContent).toMatch(/2026\D+10\D+0?1/);
      await ui.click('catalog-refresh');
      expect(ui.get('catalog').textContent).toContain('1 只股票');
      await ui.click('search');
      expect(getDefaultStore().get(commandPaletteOpenAtom)).toBe(true);
      field.value = 'replacement';
      await ui.click('save');
      expect(field.value).toBe('');
      expect(ui.get('test').textContent).toBe('测试并启用');
      expect(ui.get('settings').textContent).toContain('已停用');
      expect(ui.get('catalog-refresh').disabled).toBe(true);
      expect(queries).toEqual(['test', 'refresh']);
      await ui.click('test');
      expect(ui.get('settings-toggle').getAttribute('aria-checked')).toBe('true');
      expect(ui.get('catalog-refresh').disabled).toBe(false);
      expect(ui.get('test').textContent).toBe('测试连接');
      expect(ui.get('settings').textContent).toContain('123.45');
      await ui.click('remove');
      expect(writes).toEqual(['test-token', 'replacement']);
      await ui.click('remove-confirm');
      expect(writes).toEqual(['test-token', 'replacement', null]);
      expect(ui.get('settings-toggle').disabled).toBe(true);
      expect(ui.get('search')).not.toBeNull();
      expect(queries).toEqual(['test', 'refresh', 'activate']);
    } finally { getDefaultStore().set(commandPaletteOpenAtom, false); await ui.cleanup(); }
  });

  it('keeps cached stocks on failure, hides diagnostics and re-reads consent after failed writes', async () => {
    const fail = (code: string) => ({ ok: false as const, error: { code, message: 'private diagnostic' } });
    let enabled = true;
    const ui = await mount({
      status: async () => ok({ enabled, configured: true }),
      setEnabled: async () => fail('TUSHARE_STORAGE'),
      setToken: async () => { enabled = false; return fail('TUSHARE_STORAGE'); },
      test: async () => fail('PERMISSION_DENIED'),
      testAndEnable: async () => fail('AUTH_EXPIRED'),
      stocks: async refresh => {
        if (refresh) throw new Error('private diagnostic');
        return ok(stocks);
      },
    }, 'en-US');
    try {
      await ui.click('test');
      expect(ui.get('settings-error').textContent).toMatch(/access|permission/i);
      expect(ui.get('settings').textContent).not.toContain('private diagnostic');
      await ui.click('catalog-refresh');
      expect(ui.get('settings-error').textContent).toMatch(/network|connect/i);
      expect(ui.get('settings').textContent).not.toContain('private diagnostic');
      expect(ui.get('search')).not.toBeNull();
      ui.get('token').value = 'private token';
      await ui.click('save');
      expect(ui.get('token').value).toBe('');
      expect(ui.get('settings-toggle').getAttribute('aria-checked')).toBe('false');
      expect(ui.get('settings').textContent).not.toContain('private');
      expect(ui.get('test').textContent).toBe('Test and enable');
      await ui.click('test');
      expect(ui.get('settings-error').textContent).toMatch(/token|authentication/i);
      expect(ui.get('settings-toggle').getAttribute('aria-checked')).toBe('false');
      expect(ui.get('catalog-refresh').disabled).toBe(true);
      expect(ui.get('settings').textContent).not.toContain('private');
    } finally { await ui.cleanup(); }
  });
});

describe('ConnectionsCenter', () => {
  it('hides serialized empty account names and labels coverage and routing in Chinese', async () => {
    const entry: ConnectionEntry = {
      ...ENTRY, routingRole: 'primary', accountLabel: 'null',
      health: { ...ENTRY.health!, account: 'undefined' },
      recentResult: { capabilityId: 'market.status', ok: true, at: 123, providerId: 'longbridge', fallbackUsed: false },
    };
    const { container, root } = await render(clientWith({ list: async () => ({ ok: true, data: [entry] }) }), 'zh-CN');
    try {
      expect(container.textContent).not.toMatch(/null|undefined|market\.status/);
      expect(container.textContent).toContain('市场状态');
      expect(container.querySelector('thead')?.textContent).toContain('行情');
      expect(container.querySelector('[data-testid="primary-longbridge"]')?.getAttribute('aria-pressed')).toBe('true');
      expect(container.querySelector('[data-testid="status-longbridge"]')?.textContent).toBe('已连接');
    } finally { await act(async () => root.unmount()); container.remove(); }
  });

  it('does not mark a completed test as successful when the provider reports an error', async () => {
    const { container, root } = await render(clientWith({
      test: async () => ({ ok: true, data: { status: 'error', lastCheck: 123, latencyMs: 5 } }),
    }), 'zh-CN');
    try {
      await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="test-longbridge"]')!.click());
      const summary = container.querySelector('[role="status"]');
      expect(summary?.textContent).toContain('连接异常');
      expect(summary?.textContent).not.toContain('✓');
    } finally { await act(async () => root.unmount()); container.remove(); }
  });

  it('cancels the real pending flow and does not claim authorization before a URL exists', async () => {
    let entry = { ...ENTRY, status: 'connecting' as ConnectionEntry['status'] };
    let cancelled = false;
    const { container } = await render(clientWith({
      list: async () => ({ ok: true, data: [entry] }),
      cancelConnect: async (providerId) => {
        cancelled = providerId === 'longbridge';
        entry = { ...entry, status: 'not-connected' };
        return { ok: true, data: undefined };
      },
    }));
    expect(container.textContent).toContain('Getting the authorization link');
    expect(container.textContent).not.toContain('Waiting for authorization');
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="cancel-connect-longbridge"]')?.click();
    });
    expect(cancelled).toBe(true);
    expect(container.querySelector('[data-testid="connect-longbridge"]')).not.toBeNull();
  });

  it('exposes a manual verification link after the CLI provides a URL', async () => {
    let entry = { ...ENTRY, status: 'not-connected' as ConnectionEntry['status'] };
    const opened: string[] = [];
    const client = clientWith({
      list: async () => ({ ok: true, data: [entry] }),
      connect: async () => {
        entry = { ...entry, status: 'connecting' };
        return { ok: true, data: { status: 'connecting', verificationUrl: 'https://example.test/authorize' } };
      },
    });
    client.openExternal = async (url) => { opened.push(url); return { ok: true, data: undefined }; };
    const { container } = await render(client);
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="connect-longbridge"]')?.click();
    });
    const openLink = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Open verification page');
    expect(openLink).toBeDefined();
    await act(async () => { openLink?.click(); });
    expect(opened).toEqual(['https://example.test/authorize']);
  });

  it.each([
    ['en-US', 'Supported', 'Not supported'],
    ['zh-CN', '支持', '不支持'],
  ] as const)('renders accessible capability states in %s', async (locale, supported, unsupported) => {
    const { container } = await render(clientWith(), locale);
    const matrix = container.querySelector('[data-testid="capability-matrix"]');
    expect(matrix).not.toBeNull();
    const cells = Array.from(matrix?.querySelectorAll('tbody td:not(:first-child)') ?? []);
    const glyphs = cells.map((cell) => cell.querySelector('[aria-hidden="true"]')?.textContent);
    expect(glyphs).toContain('✓');
    expect(glyphs).toContain('—');
    for (const [index, cell] of cells.entries()) {
      const glyph = glyphs[index] ?? '';
      expect(['✓', '—']).toContain(glyph);
      expect(cell.querySelector('.sr-only')?.textContent).toBe(glyph === '✓' ? supported : unsupported);
    }
  });

  it('shows a notice when the channel is not wired', async () => {
    const client: FinagentClient = { ...fallbackClient, connections: undefined };
    const { container } = await render(client);
    expect(container.textContent).toContain("aren't wired");
  });

  it('surfaces a visible error banner when a card action fails', async () => {
    const client = clientWith({
      test: async () => ({ ok: false, error: { code: 'TIMEOUT', message: 'timed out' } }),
    });
    const { container } = await render(client);

    const testButton = container.querySelector<HTMLButtonElement>('[data-testid="test-longbridge"]');
    expect(testButton).not.toBeNull();

    await act(async () => {
      testButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const banner = container.querySelector<HTMLElement>('[data-testid="connection-error-longbridge"]');
    expect(banner).not.toBeNull();
    expect(banner?.getAttribute('role')).toBe('alert');
    expect(banner?.textContent).toContain('timed out');
  });

  it('persists enable and routing changes through the settings channel', async () => {
    const updates: unknown[] = [];
    const client = clientWith({
      setConfig: async (providerId, config) => {
        updates.push({ providerId, config });
        return { ok: true, data: ENTRY };
      },
    });
    const { container } = await render(client);

    await act(async () => {
      container
        .querySelector<HTMLInputElement>('[data-testid="enabled-longbridge"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="fallback-longbridge"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(updates).toContainEqual({ providerId: 'longbridge', config: { enabled: false } });
    expect(updates).toContainEqual({
      providerId: 'longbridge',
      config: { routingRole: 'fallback' },
    });
  });
});
