import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { AlertRuleDraft } from '../../atoms';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { AlertForm } from './AlertForm';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

async function render(symbol?: string, locale?: Parameters<typeof withI18n>[1]) {
  const submitted: AlertRuleDraft[] = [];
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      withI18n(<AlertForm symbol={symbol} onSubmit={(draft) => submitted.push(draft)} onCancel={() => {}} />, locale)
    );
  });
  const clickType = async (label: string) => {
    const button = Array.from(container.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === label
    );
    expect(button).not.toBeUndefined();
    await act(async () => {
      button!.click();
    });
  };
  const submit = async () => {
    const form = container.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  };
  return {
    container,
    submitted,
    clickType,
    submit,
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

describe('AlertForm alert type selection', () => {
  for (const [locale, groupLabel, priceAbove, news] of [
    ['en-US', 'Alert Type', 'Price Above', 'News'],
    ['zh-CN', '提醒类型', '价格高于', '新闻'],
  ] as const) {
    it(`exposes exactly one pressed alert type in ${locale} and submits the new selection`, async () => {
      const test = await render('AAPL.US', locale);
      try {
        const group = test.container.querySelector('[role="group"]');
        expect(group).not.toBeNull();
        const labelId = group!.getAttribute('aria-labelledby');
        expect(document.getElementById(labelId!)?.textContent?.trim()).toBe(groupLabel);
        const buttons = Array.from(group!.querySelectorAll('button'));
        expect(buttons).toHaveLength(8);

        const expectSelection = (selected: string) => {
          const pressed = buttons.filter((button) => button.getAttribute('aria-pressed') === 'true');
          expect(pressed.map((button) => button.textContent?.trim())).toEqual([selected]);
          expect(buttons.filter((button) => button.getAttribute('aria-pressed') === 'false')).toHaveLength(7);
        };

        expectSelection(priceAbove);
        await test.clickType(news);
        expectSelection(news);
        await test.submit();
        expect(test.submitted).toEqual([{ type: 'new_news', symbol: 'AAPL.US' }]);
      } finally {
        await test.cleanup();
      }
    });
  }
});

describe('AlertForm symbol normalization', () => {
  it('accepts a pasted symbol with surrounding whitespace and submits it trimmed', async () => {
    const test = await render(' AAPL.US ');
    try {
      await test.clickType('News');
      await test.submit();
      expect(test.submitted).toHaveLength(1);
      expect(test.submitted[0]?.symbol).toBe('AAPL.US');
    } finally {
      await test.cleanup();
    }
  });

  it('still rejects a blank symbol', async () => {
    const test = await render('   ');
    try {
      await test.clickType('News');
      await test.submit();
      expect(test.submitted).toHaveLength(0);
      expect(test.container.textContent).toContain('Symbol is required');
    } finally {
      await test.cleanup();
    }
  });

  it('still rejects an invalid symbol that only has whitespace around it', async () => {
    const test = await render(' AA PL.US ');
    try {
      await test.clickType('News');
      await test.submit();
      expect(test.submitted).toHaveLength(0);
      expect(test.container.textContent).toContain('Invalid format');
      expect(test.container.textContent).toContain('600519.SH');
      expect(test.container.textContent).toContain('300750.SZ');
    } finally {
      await test.cleanup();
    }
  });
});
