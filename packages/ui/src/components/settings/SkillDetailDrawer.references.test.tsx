import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { fallbackClient, FinagentClientProvider, type FinagentClient, type SkillListItem } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { initI18nForSettingsTests } from '../../test/i18nSettings';
import { SkillDetailDrawer } from './SkillDetailDrawer';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  initI18nForSettingsTests();
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

const SKILL: SkillListItem = {
  id: 'longbridge',
  name: 'Longbridge',
  keywords: ['quote'],
  enabled: true,
  description: 'Market data via Longbridge CLI',
  riskLevel: 'read_only',
  tier: 'read',
};

const ONE = 'references/one.md';
const TWO = 'references/two.md';

type ReadResult = Awaited<ReturnType<FinagentClient['skills']['readResource']>>;

interface Deferred {
  resolve: (value: ReadResult) => void;
}

/** Client whose readResource calls stay pending until the test settles them, keyed by path. */
function createControlledClient() {
  const pending = new Map<string, Deferred>();
  const client: FinagentClient = {
    ...fallbackClient,
    skills: {
      ...fallbackClient.skills,
      listResources: async () => ({
        ok: true,
        data: [
          { skillId: SKILL.id, path: ONE, kind: 'reference' },
          { skillId: SKILL.id, path: TWO, kind: 'reference' },
        ],
      }),
      readResource: (_skillId: string, path: string) =>
        new Promise<ReadResult>((resolve) => {
          pending.set(path, { resolve });
        }),
    },
  };
  const settle = (path: string, value: ReadResult) => {
    const deferred = pending.get(path);
    if (!deferred) throw new Error(`no pending read for ${path}`);
    pending.delete(path);
    deferred.resolve(value);
  };
  return { client, settle };
}

async function renderDrawer(client: FinagentClient) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <FinagentClientProvider client={client}>
        <SkillDetailDrawer skill={SKILL} onClose={() => {}} togglingId={null} toggleError={null} onToggle={() => {}} />
      </FinagentClientProvider>
    );
  });
  const drawer = document.querySelector<HTMLElement>('[data-testid="skill-detail-drawer"]');
  if (!drawer) throw new Error('drawer not found');
  const button = (path: string) => {
    const el = drawer.querySelector<HTMLButtonElement>(`[data-testid="skill-resource-${path}"]`);
    if (!el) throw new Error(`reference button ${path} not found`);
    return el;
  };
  const click = async (path: string) => {
    await act(async () => {
      button(path).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
  };
  const isActive = (path: string) => button(path).className.includes('bg-[var(--mac-blue-soft)]');
  const preview = () => drawer.querySelector<HTMLElement>('[data-testid="skill-resource-content"]')?.textContent ?? null;
  const cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return { drawer, click, isActive, preview, cleanup };
}

describe('SkillDetailDrawer reference preview ordering', () => {
  it('keeps the latest reference when an earlier read resolves after it', async () => {
    const { client, settle } = createControlledClient();
    const view = await renderDrawer(client);

    await view.click(ONE);
    await view.click(TWO);

    await act(async () => settle(TWO, { ok: true, data: 'TWO body text' }));
    expect(view.isActive(TWO)).toBe(true);
    expect(view.preview()).toBe('TWO body text');

    await act(async () => settle(ONE, { ok: true, data: 'ONE body text' }));
    expect(view.isActive(TWO)).toBe(true);
    expect(view.isActive(ONE)).toBe(false);
    expect(view.preview()).toBe('TWO body text');
    expect(view.drawer.textContent).not.toContain('ONE body text');

    await view.cleanup();
  });

  it('ignores a late error from the previously selected reference', async () => {
    const { client, settle } = createControlledClient();
    const view = await renderDrawer(client);

    await view.click(ONE);
    await view.click(TWO);

    await act(async () => settle(TWO, { ok: true, data: 'TWO body text' }));
    await act(async () =>
      settle(ONE, { ok: false, error: { code: 'READ_FAILED', message: 'ONE failed to load' } } as ReadResult)
    );

    expect(view.isActive(TWO)).toBe(true);
    expect(view.preview()).toBe('TWO body text');
    expect(view.drawer.textContent).not.toContain('ONE failed to load');

    await view.cleanup();
  });

  it('keeps the loading state for the current reference while a stale read finishes', async () => {
    const { client, settle } = createControlledClient();
    const view = await renderDrawer(client);

    await view.click(ONE);
    await view.click(TWO);

    await act(async () => settle(ONE, { ok: true, data: 'ONE body text' }));
    expect(view.isActive(TWO)).toBe(true);
    expect(view.preview()).toBeNull();
    expect(view.drawer.textContent).toContain(TWO);
    expect(view.drawer.textContent).not.toContain('ONE body text');

    await act(async () => settle(TWO, { ok: true, data: 'TWO body text' }));
    expect(view.preview()).toBe('TWO body text');

    await view.cleanup();
  });
});

it('shows resource-list errors and continues past a failed reference in the advanced view', async () => {
  const { client } = createControlledClient();
  const rejected = async (): Promise<never> => { throw new Error('private transport diagnostic'); };
  const broken = await renderDrawer({ ...client, skills: { ...client.skills, listResources: rejected } });
  try {
    expect(broken.drawer.textContent).toContain('Unavailable');
    expect(broken.drawer.textContent).not.toContain('private transport diagnostic');
  } finally { await broken.cleanup(); }
  const view = await renderDrawer({ ...client, skills: { ...client.skills,
    readResource: async (_, path) => path === ONE ? rejected() : { ok: true, data: 'second document' },
  } });
  try {
    await view.click(ONE);
    expect(view.drawer.textContent).toContain('Unavailable');
    await view.click(TWO);
    expect(view.preview()).toBe('second document');
    await act(async () => view.drawer.querySelector<HTMLButtonElement>('[data-testid="skill-advanced-toggle"]')!.click());
    expect(view.drawer.textContent).not.toContain('private transport diagnostic');
    expect(view.drawer.textContent?.split('second document')).toHaveLength(3);
    expect(view.drawer.textContent).toContain('Unavailable');
  } finally { await view.cleanup(); }
});
