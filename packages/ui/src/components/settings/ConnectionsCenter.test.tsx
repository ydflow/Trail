import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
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

describe('ConnectionsCenter', () => {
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
