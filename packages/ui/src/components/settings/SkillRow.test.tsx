import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { SkillListItem } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { initI18nForSettingsTests } from '../../test/i18nSettings';
import { SkillRow } from './SkillRow';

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

async function renderRow() {
  const opened: HTMLElement[] = [];
  let toggled = 0;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <SkillRow
        skill={SKILL}
        togglingId={null}
        toggleError={null}
        onToggle={() => {
          toggled += 1;
        }}
        onOpen={(_, trigger) => opened.push(trigger)}
      />
    );
  });
  return { container, opened, toggled: () => toggled };
}

describe('SkillRow controls', () => {
  it('keeps the switch out of the control that opens the detail drawer', async () => {
    const { container } = await renderRow();
    const opener = container.querySelector<HTMLElement>('[data-testid="skill-row-longbridge"]')!;
    const toggle = container.querySelector<HTMLElement>('[role="switch"]')!;

    expect(opener.tagName).toBe('BUTTON');
    expect(opener.getAttribute('role')).toBeNull();
    expect(opener.getAttribute('aria-haspopup')).toBe('dialog');
    expect(opener.querySelector('[role="switch"]')).toBeNull();
    expect(opener.contains(toggle)).toBe(false);
    expect(toggle.hasAttribute('disabled')).toBe(false);
  });

  it('opens the drawer from the opener only, and the switch only toggles', async () => {
    const { container, opened, toggled } = await renderRow();
    const opener = container.querySelector<HTMLElement>('[data-testid="skill-row-longbridge"]')!;
    const toggle = container.querySelector<HTMLElement>('[role="switch"]')!;

    await act(async () => {
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(toggled()).toBe(1);
    expect(opened).toHaveLength(0);

    await act(async () => {
      opener.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(opened).toEqual([opener]);
    expect(toggled()).toBe(1);
  });
});
