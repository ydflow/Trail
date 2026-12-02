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
  enabled: false,
  description: 'Market data via Longbridge CLI',
  riskLevel: 'read_only',
  tier: 'read',
};

function pressTab(shiftKey: boolean) {
  const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
  document.dispatchEvent(event);
  return event;
}

async function renderDrawer(skill: SkillListItem = SKILL, client: FinagentClient = fallbackClient) {
  const opener = document.createElement('button');
  opener.textContent = 'opener';
  document.body.appendChild(opener);
  opener.focus();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <FinagentClientProvider client={client}>
        <SkillDetailDrawer
          skill={skill}
          onClose={() => {}}
          togglingId={null}
          toggleError={null}
          onToggle={() => {}}
        />
      </FinagentClientProvider>
    );
  });
  const drawer = document.querySelector<HTMLElement>('[data-testid="skill-detail-drawer"]');
  if (!drawer) throw new Error('drawer not found');
  const focusable = Array.from(drawer.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex]:not([tabindex="-1"])'));
  return { opener, root, drawer, focusable };
}

describe('SkillDetailDrawer focus handling', () => {
  it('keeps Tab and Shift+Tab inside the modal drawer', async () => {
    const { root, drawer, focusable } = await renderDrawer();
    expect(focusable.length).toBeGreaterThan(1);

    focusable[focusable.length - 1].focus();
    const forward = pressTab(false);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusable[0]);

    const backward = pressTab(true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusable[focusable.length - 1]);
    expect(drawer.contains(document.activeElement)).toBe(true);

    await act(async () => root.unmount());
  });

  it('returns focus to the element that opened the drawer when it closes', async () => {
    const { opener, root, drawer } = await renderDrawer();
    expect(drawer.contains(document.activeElement)).toBe(true);
    await act(async () => root.unmount());
    expect(document.activeElement).toBe(opener);
  });

  it('puts a scrollable reference document in the Tab cycle', async () => {
    const enabled: SkillListItem = { ...SKILL, enabled: true };
    const client: FinagentClient = {
      ...fallbackClient,
      skills: {
        ...fallbackClient.skills,
        listResources: async () => ({
          ok: true,
          data: [{ skillId: enabled.id, path: 'references/guide.md', kind: 'reference' }],
        }),
        readResource: async () => ({ ok: true, data: 'long\n'.repeat(200) }),
      },
    };
    const { root, drawer } = await renderDrawer(enabled, client);

    const open = drawer.querySelector<HTMLButtonElement>('[data-testid="skill-resource-references/guide.md"]');
    expect(open).not.toBeNull();
    await act(async () => open?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    const doc = drawer.querySelector<HTMLElement>('[data-testid="skill-resource-content"]');
    expect(doc).not.toBeNull();
    expect(doc?.tabIndex).toBe(0);

    await act(async () => root.unmount());
  });
});
