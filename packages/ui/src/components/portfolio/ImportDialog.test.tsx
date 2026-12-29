import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ApiResult, ManualPortfolio, PortfolioImportDraft, PortfolioImportRow } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';

let dom: ReturnType<typeof installHappyDom>;
let ImportDialog: typeof import('./ImportDialog').ImportDialog;

beforeAll(async () => {
  dom = installHappyDom();
  ({ ImportDialog } = await import('./ImportDialog'));
});

afterAll(async () => {
  // Radix defers focus restoration until the next task and still needs CustomEvent.
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  dom.restore();
});

function row(overrides: Partial<PortfolioImportRow>): PortfolioImportRow {
  return {
    symbol: 'AAPL.US',
    name: 'Apple',
    quantity: 100,
    costPrice: 180.5,
    currency: 'USD',
    confidence: 1.0,
    issues: [],
    ...overrides,
  };
}

function makeDraft(): PortfolioImportDraft {
  return {
    id: 'draft_test',
    source: 'paste',
    rows: [
      row({}),
      row({ symbol: '0700.HK', name: 'Tencent', quantity: 500, costPrice: 320, currency: 'HKD' }),
    ],
    importedAt: 1_000,
    warnings: [],
  };
}

/** Stub the preload surface the loaders read (`window.electronAPI`). */
function stubApi(
  overrides: {
    parse?: (input: { source: string; text: string }) => Promise<ApiResult<PortfolioImportDraft>>;
    confirm?: (input: { draft: PortfolioImportDraft; name: string }) => Promise<ApiResult<ManualPortfolio>>;
  } = {}
) {
  const api = {
    portfolioImport: {
      parse: overrides.parse ?? (async () => ({ ok: true as const, data: makeDraft() })),
      confirm:
        overrides.confirm ??
        (async (input: { draft: PortfolioImportDraft; name: string }) => ({
          ok: true as const,
          data: {
            id: 'manual_1',
            name: input.name,
            holdings: [],
            updatedAt: 1_000,
          } satisfies ManualPortfolio,
        })),
      listManual: async () => ({ ok: true as const, data: [] }),
    },
  };
  (window as unknown as { electronAPI?: unknown }).electronAPI = api;
}

async function render(onImported: () => void = () => {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(withI18n(<ImportDialog open onClose={() => {}} onImported={onImported} />));
  });
  return { container, root };
}

function ReopenableDialog({ onImported }: { onImported: () => void }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open again</button>
      <ImportDialog open={open} onClose={() => setOpen(false)} onImported={onImported} />
    </>
  );
}

async function renderReopenable(onImported: () => void = () => {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<ReopenableDialog onImported={onImported} />)));
  const click = (label: string) =>
    act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((item) => (item.getAttribute('aria-label') ?? item.textContent)?.includes(label))!
        .click();
    });
  const paste = async (text: string) => {
    await click('Paste holdings');
    container.querySelector('textarea')!.value = text;
    await click('Parse');
  };
  return { container, root, click, paste };
}

describe('ImportDialog', () => {
  it('offers Paste / CSV / Screenshot source buttons', async () => {
    const { container } = await render();
    const text = container.textContent ?? '';
    expect(text).toContain('Paste holdings');
    expect(text).toContain('Import CSV file');
    expect(text).toContain('Screenshot (coming soon)');
    const buttons = Array.from(container.querySelectorAll('button'));
    const screenshot = buttons.find((button) => button.textContent?.includes('Screenshot'));
    expect((screenshot as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows an empty CSV error on the source picker and resets the file input', async () => {
    stubApi();
    const { container, root } = await render();
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const transfer = new window.DataTransfer();
    transfer.items.add(new window.File([], 'empty.csv', { type: 'text/csv' }));
    input.files = transfer.files;

    const previousReader = globalThis.FileReader;
    globalThis.FileReader = window.FileReader;
    try {
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await dom.window.happyDOM.waitUntilComplete();
      });
      expect(container.textContent).toContain('Import CSV file');
      expect(container.textContent).toContain('The file is empty.');
      expect(input.value).toBe('');
    } finally {
      if (previousReader) globalThis.FileReader = previousReader;
      else Reflect.deleteProperty(globalThis, 'FileReader');
      await act(async () => root.unmount());
    }
  });

  it('clears the empty-paste error when going back to the source picker', async () => {
    stubApi();
    const { container, root } = await render();

    await act(async () => {
      const pasteButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Paste holdings')
      );
      pasteButton?.click();
    });
    await act(async () => {
      const parseButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Parse')
      );
      parseButton?.click();
    });
    expect(container.textContent).toContain('Paste some holdings first');

    await act(async () => {
      const backButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Back')
      );
      backButton?.click();
    });
    expect(container.textContent).toContain('Import CSV file');
    expect(container.textContent).not.toContain('Paste some holdings first');
    await act(async () => root.unmount());
  });

  it('does not carry the empty CSV error into the paste step', async () => {
    stubApi();
    const { container, root } = await render();
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const transfer = new window.DataTransfer();
    transfer.items.add(new window.File([], 'empty.csv', { type: 'text/csv' }));
    input.files = transfer.files;

    const previousReader = globalThis.FileReader;
    globalThis.FileReader = window.FileReader;
    try {
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await dom.window.happyDOM.waitUntilComplete();
      });
      expect(container.textContent).toContain('The file is empty.');
    } finally {
      if (previousReader) globalThis.FileReader = previousReader;
      else Reflect.deleteProperty(globalThis, 'FileReader');
    }

    await act(async () => {
      const pasteButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Paste holdings')
      );
      pasteButton?.click();
    });
    expect(container.querySelector('textarea')).not.toBeNull();
    expect(container.textContent).not.toContain('The file is empty.');
    await act(async () => root.unmount());
  });

  it('keeps the empty CSV error when an earlier paste parse fails after going back', async () => {
    const pendingParse = Promise.withResolvers<ApiResult<PortfolioImportDraft>>();
    let parsedSource = '';
    stubApi({
      parse: (input) => {
        parsedSource = input.source;
        return pendingParse.promise;
      },
    });
    const { container, root } = await render();
    const button = (label: string) =>
      Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.includes(label))!;

    await act(async () => button('Paste holdings').click());
    container.querySelector('textarea')!.value = 'AAPL.US 100 180.5';
    await act(async () => button('Parse').click());
    expect(parsedSource).toBe('paste');
    await act(async () => button('Back').click());

    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const transfer = new window.DataTransfer();
    transfer.items.add(new window.File([], 'empty.csv', { type: 'text/csv' }));
    input.files = transfer.files;

    const previousReader = globalThis.FileReader;
    globalThis.FileReader = window.FileReader;
    try {
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await dom.window.happyDOM.waitUntilComplete();
      });
      expect(container.textContent).toContain('The file is empty.');

      await act(async () => {
        pendingParse.resolve({ ok: false, error: { code: 'PARSE_FAILED', message: 'Parse failed' } });
      });
      expect(container.textContent).toContain('Import CSV file');
      expect(container.textContent).toContain('The file is empty.');
      expect(container.textContent).not.toContain('not available in this build');
    } finally {
      if (previousReader) globalThis.FileReader = previousReader;
      else Reflect.deleteProperty(globalThis, 'FileReader');
      await act(async () => root.unmount());
    }
  });

  it('blocks confirming a CSV with an unclosed quote until the corrected file is previewed', async () => {
    const broken = 'Symbol,Quantity,Cost,Name\n600519.SH,100,1450,贵州茅台\n300750.SZ,200,180.50,"宁德时代\n600276.SH,100,45,恒瑞医药\n';
    const fixed = broken.replace('"宁德时代', '"宁德时代"');
    const first = row({ symbol: '600519.SH', name: '贵州茅台', costPrice: 1450, currency: undefined });
    const second = row({ symbol: '300750.SZ', name: '宁德时代', quantity: 200, currency: undefined });
    const third = row({ symbol: '600276.SH', name: '恒瑞医药', costPrice: 45, currency: undefined });
    const rowsByText: Record<string, PortfolioImportRow[]> = {
      [broken]: [
        first,
        {
          ...second,
          name: '宁德时代\n600276.SH,100,45,恒瑞医药',
          confidence: 0,
          issues: ['Unterminated quoted field at line 3'],
          unterminatedQuoteLine: 3,
        },
      ],
      [fixed]: [first, second, third],
    };
    const confirmed: PortfolioImportDraft[] = [];
    stubApi({
      parse: async (input) => ({ ok: true, data: { ...makeDraft(), source: 'csv', rows: rowsByText[input.text] } }),
      confirm: async (input) => {
        confirmed.push(input.draft);
        return { ok: true, data: { id: 'manual_1', name: input.name, holdings: [], updatedAt: 1_000 } };
      },
    });
    const { container, root } = await render();
    const button = (label: string) =>
      Array.from(container.querySelectorAll('button')).find((item) => item.textContent === label)!;
    const choose = async (text: string) => {
      const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      const transfer = new window.DataTransfer();
      transfer.items.add(new window.File([text], 'holdings.csv', { type: 'text/csv' }));
      input.files = transfer.files;
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await dom.window.happyDOM.waitUntilComplete();
      });
    };

    const previousReader = globalThis.FileReader;
    globalThis.FileReader = window.FileReader;
    try {
      await choose(broken);
      expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
      expect(container.textContent).toContain('贵州茅台');
      expect(button('Confirm Import').disabled).toBe(true);
      expect(container.textContent).toContain('starting at line 3 of the file has an unclosed quote');
      await act(async () => button('Confirm Import').click());
      expect(confirmed).toEqual([]);

      await act(async () => button('Back').click());
      expect(container.textContent).toContain('Import CSV file');
      await choose(fixed);
      expect(container.querySelectorAll('tbody tr')).toHaveLength(3);
      expect(container.textContent).not.toContain('unclosed quote');
      expect(button('Back')).toBeUndefined();
      expect(button('Confirm Import').disabled).toBe(false);
      await act(async () => button('Confirm Import').click());
      expect(confirmed.map((draft) => draft.rows)).toEqual([[first, second, third]]);
    } finally {
      if (previousReader) globalThis.FileReader = previousReader;
      else Reflect.deleteProperty(globalThis, 'FileReader');
      await act(async () => root.unmount());
    }
  });

  it('runs the full paste → review → confirm flow through the stubbed client', async () => {
    let parsedSource = '';
    let confirmedName = '';
    let imported = false;
    stubApi({
      parse: async (input) => {
        parsedSource = input.source;
        const draft = makeDraft();
        return { ok: true, data: draft };
      },
      confirm: async (input) => {
        confirmedName = input.name;
        return {
          ok: true,
          data: { id: 'manual_1', name: input.name, holdings: [], updatedAt: 1_000 },
        };
      },
    });
    const { container, root } = await render(() => {
      imported = true;
    });

    // Paste step
    await act(async () => {
      const pasteButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Paste holdings')
      );
      pasteButton?.click();
    });
    const textarea = container.querySelector('textarea');
    expect(textarea).not.toBeNull();
    expect(textarea?.placeholder).toContain('300750.SZ');
    expect(container.querySelector('pre')?.textContent).toContain('600276.SH');
    await act(async () => {
      if (textarea) {
        // Uncontrolled textarea — direct DOM write is read at Parse time.
        textarea.value = 'AAPL.US 100 180.5\n0700.HK 500 320';
      }
    });
    await act(async () => {
      const parseButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Parse')
      );
      parseButton?.click();
    });

    // Review step: rows visible, then confirm.
    const reviewText = container.textContent ?? '';
    expect(parsedSource).toBe('paste');
    expect(reviewText).toContain('AAPL.US');
    expect(reviewText).toContain('0700.HK');
    await act(async () => {
      const confirmButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Confirm Import')
      );
      confirmButton?.click();
    });
    expect(confirmedName).toBe('Manual Portfolio');
    expect(imported).toBe(true);
    await act(async () => root.unmount());
  });

  it('renders warnings and review-required rows after parsing low-confidence input', async () => {
    stubApi({
      parse: async () => ({
        ok: true,
        data: {
          id: 'draft_low',
          source: 'paste',
          rows: [
            row({}),
            row({
              symbol: 'TSLA',
              confidence: 0.3,
              issues: ['Symbol "TSLA" is missing a market suffix (e.g. TSLA.US)'],
            }),
          ],
          importedAt: 1_000,
          warnings: ['1 row needs review'],
        },
      }),
    });
    const { container } = await render();

    await act(async () => {
      const pasteButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Paste holdings')
      );
      pasteButton?.click();
    });
    const textarea = container.querySelector('textarea');
    await act(async () => {
      if (textarea) {
        textarea.value = 'TSLA 100 200';
      }
    });
    await act(async () => {
      const parseButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Parse')
      );
      parseButton?.click();
    });

    const text = container.textContent ?? '';
    expect(text).toContain('1 row needs review');
    expect(text).toContain('review required');
    expect(text).toContain('TSLA');
  });

  it('shows an error when parsing is unavailable (channel absent)', async () => {
    (window as unknown as { electronAPI?: unknown }).electronAPI = undefined;
    const { container } = await render();

    await act(async () => {
      const pasteButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Paste holdings')
      );
      pasteButton?.click();
    });
    const textarea = container.querySelector('textarea');
    await act(async () => {
      if (textarea) {
        textarea.value = 'AAPL.US 100 180.5';
      }
    });
    await act(async () => {
      const parseButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Parse')
      );
      parseButton?.click();
    });
    expect(container.textContent).toContain('not available in this build');
  });

  it.each([
    ['success', { ok: true, data: makeDraft() }],
    ['error', { ok: false, error: { code: 'PARSE_FAILED', message: 'Parse failed' } }],
  ] as Array<[string, ApiResult<PortfolioImportDraft>]>)(
    'reopens on the source picker when a parse %s arrives after closing',
    async (_outcome, result) => {
      const pendingParse = Promise.withResolvers<ApiResult<PortfolioImportDraft>>();
      let confirms = 0;
      stubApi({
        parse: () => pendingParse.promise,
        confirm: async () => {
          confirms += 1;
          return { ok: false, error: { code: 'UNEXPECTED', message: 'Unexpected confirm' } };
        },
      });
      const { container, root, click, paste } = await renderReopenable();

      await paste('AAPL.US 100 180.5');
      await click('Close dialog');
      expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);
      await act(async () => pendingParse.resolve(result));
      expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);

      await click('Open again');
      const text = container.querySelector('[role="dialog"]')?.textContent ?? '';
      expect(text).toContain('Paste holdings');
      expect(text).toContain('Import CSV file');
      expect(text).not.toContain('AAPL.US');
      expect(text).not.toContain('not available in this build');
      expect(confirms).toBe(0);
      await act(async () => root.unmount());
    }
  );

  it.each(['before', 'after'])(
    'confirms only the reopened draft when the closed parse returns %s it',
    async (order) => {
      const closedParse = Promise.withResolvers<ApiResult<PortfolioImportDraft>>();
      const currentParse = Promise.withResolvers<ApiResult<PortfolioImportDraft>>();
      const closedDraft = makeDraft();
      const currentDraft = { ...makeDraft(), id: 'draft_current', rows: [row({ symbol: '600519.SH' })] };
      const confirmed: PortfolioImportDraft[] = [];
      let imports = 0;
      stubApi({
        parse: ({ text }) => (text.startsWith('AAPL.US') ? closedParse.promise : currentParse.promise),
        confirm: async (input) => {
          confirmed.push(input.draft);
          return { ok: true, data: { id: 'manual_1', name: input.name, holdings: [], updatedAt: 1_000 } };
        },
      });
      const { container, root, click, paste } = await renderReopenable(() => {
        imports += 1;
      });

      await paste('AAPL.US 100 180.5');
      await click('Close dialog');
      await click('Open again');
      await paste('600519.SH 100 10');

      if (order === 'before') {
        await act(async () => closedParse.resolve({ ok: true, data: closedDraft }));
        expect(container.querySelector('textarea')!.value).toBe('600519.SH 100 10');
        await act(async () => currentParse.resolve({ ok: true, data: currentDraft }));
      } else {
        await act(async () => currentParse.resolve({ ok: true, data: currentDraft }));
        await act(async () => closedParse.resolve({ ok: true, data: closedDraft }));
      }
      expect(container.textContent).toContain('600519.SH');
      expect(container.textContent).not.toContain('AAPL.US');
      expect(confirmed).toEqual([]);

      await click('Confirm Import');
      expect(confirmed).toEqual([currentDraft]);
      expect(imports).toBe(1);
      expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);
      await act(async () => root.unmount());
    }
  );
});
