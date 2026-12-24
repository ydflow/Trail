import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import type { AnnouncementCommand, AnnouncementStatus } from '@finagent/core';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const symbol = '600519.SH';
const off: AnnouncementStatus = {
  symbol, enabled: false, state: 'off', connections: { tushare: 'ready' },
  added: 0, duplicates: 0, items: [],
};
const live: AnnouncementStatus = {
  ...off, enabled: true, state: 'idle', source: 'tushare', from: '2025-04-01', allowHostedPdf: true,
  through: '2025-04-30', lastSuccess: 1750000000000, added: 2, duplicates: 1,
  items: [
    { id: 'revision', title: '修订文件', source: 'tushare', published: '2025-04-29T10:15', state: 'ready',
      previousId: 'old', documentId: 'new' },
    { id: 'gap', title: '缺口', source: 'tushare', published: '2025-04-28', state: 'unsupported' },
    { id: 'first', title: '首次披露', source: 'tushare', published: '2025-04-27', state: 'ready', documentId: 'old' },
    { id: 'deleted', title: '已删除', source: 'tushare', published: '2025-04-15', state: 'deleted', documentId: 'gone' },
  ],
};

async function mount(api: FinagentClient['announcements'], test: (tools: {
  container: HTMLElement;
  find: (id: string) => HTMLInputElement;
  click: (id: string) => Promise<void>;
  fill: (id: string, value: string) => Promise<void>;
  render: (ticker: string) => Promise<void>;
  opened: string[];
}) => Promise<void>, lang: 'en-US' | 'zh-CN' = 'zh-CN') {
  const { createRoot } = await import('react-dom/client');
  const { Announcements } = await import('./Announcements');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const find = (id: string) => container.querySelector<HTMLInputElement>('[data-testid="announcement-' + id + '"]')!;
  const click = async (id: string) => { await act(async () => find(id).click()); };
  const fill = async (id: string, value: string) => {
    await act(async () => {
      const input = find(id);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const opened: string[] = [];
  const render = async (ticker: string) => {
    await act(async () => root.render(withI18n(
      <FinagentClientProvider client={{ ...fallbackClient, announcements: api }}>
        <Announcements symbol={ticker} names={{}} choose={() => {}} open={id => opened.push(id)} />
      </FinagentClientProvider>, lang)));
  };
  try {
    await render(symbol);
    await test({ container, find, click, fill, render, opened });
  } finally { await act(async () => root.unmount()); container.remove(); }
}

it('requests only local status until both Tushare discovery and the hosted PDF transfer have scoped consent', async () => {
  const calls: AnnouncementCommand[] = [];
  await mount({ command: async input => {
    calls.push(input);
    return { ok: true, data: input.action === 'enable' ? live : off };
  } }, async ({ container, find, click, fill }) => {
    expect(find('status').dataset.state).toBe('off');
    await click('configure');
    expect(container.textContent).toContain('api.tushare.pro');
    expect(find('source').readOnly).toBe(true);
    expect(find('source').dataset.source).toBe('tushare');
    expect(container.querySelectorAll('[data-testid="announcement-connection"]')).toHaveLength(1);
    expect(container.textContent).not.toContain('巨潮');
    const label = find('hosted-pdf').closest('label')!.textContent;
    expect(label).toContain('static.cninfo.com.cn');
    expect(label).toContain('公开文件路径');
    expect(label).toContain('不发送凭据');
    expect(find('enable').disabled).toBe(true);
    await act(async () => { find('enable').closest('form')!.dispatchEvent(new Event('submit', { bubbles: true })); });
    await fill('from', '2025-04-01');
    expect(find('hosted-pdf').checked).toBe(false);
    await click('hosted-pdf');
    await click('consent');
    await fill('through', '2025-03-31');
    expect(find('consent').checked).toBe(false);
    expect(find('hosted-pdf').checked).toBe(false);
    expect(find('enable').disabled).toBe(true);
    await fill('through', '2025-04-30');
    await click('consent');
    await fill('from', '2025-04-02');
    expect(find('consent').checked).toBe(false);
    await fill('from', '2025-04-01');
    expect(calls.every(call => call.action === 'status')).toBe(true);
    await click('consent');
    await click('hosted-pdf');
    expect(find('consent').checked).toBe(false);
    expect(find('enable').disabled).toBe(true);
    await click('consent');
    await click('enable');
    expect(calls.at(-1)).toEqual({ action: 'enable', symbol, source: 'tushare', from: '2025-04-01',
      through: '2025-04-30', consent: true, allowHostedPdf: true });
    expect(find('status').dataset.enabled).toBe('true');
    expect(find('status').dataset.allowHostedPdf).toBe('true');
    expect(find('consent')).toBeNull();
  });
});

it('defaults to Tushare metadata only and never turns a publication link into an accessible original', async () => {
  const calls: AnnouncementCommand[] = [];
  const metadata: AnnouncementStatus = { ...live, allowHostedPdf: false, added: 0, items: [
    { id: 'title', title: '公告目录', source: 'tushare', published: '2025-04-27', state: 'link_only' },
  ] };
  await mount({ command: async input => {
    calls.push(input);
    return { ok: true, data: input.action === 'enable' ? metadata : off };
  } }, async ({ find, click, container }) => {
    await click('configure');
    expect(find('hosted-pdf').checked).toBe(false);
    await click('consent');
    await click('enable');
    expect(calls.at(-1)).toMatchObject({ action: 'enable', symbol, source: 'tushare',
      consent: true, allowHostedPdf: false });
    expect(find('status').dataset.allowHostedPdf).toBe('false');
    expect(container.textContent).toContain('仅同步公告目录');
    expect(find('item').textContent).toContain('未授权下载');
    expect(!!find('open')).toBe(false);
  });
});

it('provides no other connection or grant when Tushare is missing', async () => {
  const data: AnnouncementStatus = { ...off, connections: { tushare: 'missing' } };
  await mount({ command: async () => ({ ok: true, data }) }, async ({ container, find, click }) => {
    await click('configure');
    expect(find('consent').disabled).toBe(true);
    expect(find('enable').disabled).toBe(true);
    expect(container.textContent).not.toContain('CNINFO');
    expect(find('hosted-pdf').disabled).toBe(true);
    expect(find('hosted-pdf').closest('label')!.textContent).toContain('static.cninfo.com.cn');
  }, 'en-US');
});

it('opens exact local revisions, marks gaps and never exposes error text or treats date-only values as midnight', async () => {
  await mount({ command: async input => input.action === 'refresh'
    ? { ok: false, error: { code: 'NETWORK_ERROR', message: 'Private URL' } }
    : { ok: true, data: live } }, async ({ container, find, click, opened }) => {
    expect(container.querySelectorAll('[data-testid="announcement-open"]')).toHaveLength(2);
    expect(container.querySelector('[data-state="unsupported"] button')).toBeNull();
    expect(container.querySelector('[data-state="deleted"] button')).toBeNull();
    expect(container.textContent).toContain('2025-04-29 10:15');
    expect(container.textContent).not.toContain('2025-04-27 00:00');
    await click('open');
    await click('previous');
    expect(opened).toEqual(['new', 'old']);
    await click('refresh');
    expect(find('error').dataset.code).toBe('NETWORK_ERROR');
    expect(container.innerHTML).not.toContain('Private URL');
    expect(container.textContent).toContain('修订文件');
  }, 'en-US');
});

it('allows revocation during an update and rejects its late completion while retaining previously saved originals', async () => {
  let finish!: (value: AnnouncementStatus) => void;
  const pending = new Promise<AnnouncementStatus>(resolve => { finish = resolve; });
  await mount({ command: async input => ({ ok: true, data: input.action === 'refresh' ? await pending
    : input.action === 'revoke' ? { ...off, items: live.items } : live }) }, async ({ find, click }) => {
    await click('refresh');
    expect(find('refresh').disabled).toBe(true);
    expect(find('revoke').disabled).toBe(false);
    await click('revoke');
    await act(async () => finish(live));
    expect(find('status').dataset.enabled).toBe('false');
    expect(find('open')).toBeTruthy();
    expect(find('refresh')).toBeNull();
  });
});

it('cannot carry authorization or old documents to a different company or unsupported ticker', async () => {
  const calls: AnnouncementCommand[] = [];
  await mount({ command: async input => {
    calls.push(input);
    return { ok: true, data: { ...off, symbol: input.symbol } };
  } }, async ({ find, click, render }) => {
    await click('configure');
    await click('consent');
    await render('300750.SZ');
    expect(find('consent')).toBeNull();
    await render('AAPL');
    expect(find('configure')).toBeNull();
    expect(calls.map(call => call.symbol)).toEqual([symbol, '300750.SZ']);
  });
});

it('does not reopen a prior grant after expired credentials disable a newly enabled company', async () => {
  const expired = { ...live, state: 'error' as const, error: 'AUTH_EXPIRED', enabled: false };
  await mount({ command: async input => ({
    ok: true, data: input.action === 'enable' ? live : input.action === 'refresh' ? expired : off,
  }) }, async ({ click, find }) => {
    await click('configure');
    await click('consent');
    await click('enable');
    await click('refresh');
    expect(find('status').dataset.enabled).toBe('false');
    expect(find('error').dataset.code).toBe('AUTH_EXPIRED');
    expect(!!find('consent')).toBe(false);
    expect(!!find('configure')).toBe(true);
    expect(find('open')).toBeTruthy();
  });
});

it('drops replies for another company and suppresses unknown error messages', async () => {
  await mount({ command: async () => ({ ok: true, data: { ...live, symbol: '300750.SZ' } }) },
    async ({ find, container }) => {
      expect(find('error').dataset.code).toBe('INVALID_INPUT');
      expect(container.textContent).not.toContain('修订文件');
      expect(find('refresh')).toBeNull();
    });
  await mount({ command: async () => { throw new Error('Private token'); } }, async ({ find, container }) => {
    expect(find('error').dataset.code).toBe('UNKNOWN');
    expect(container.textContent).not.toContain('Private token');
    expect(find('configure')).toBeNull();
  });
});
