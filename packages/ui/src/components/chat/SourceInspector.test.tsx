import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import type { Message } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { makeAnswerBlockTestI18n } from '../../test/answerBlockI18nTest';
import { I18nextProvider } from 'react-i18next';
import { AnswerContent } from './AnswerContent';
import { answerForClipboard, tableForClipboard } from './CopyAnswer';
import { collectCitationSources } from '../../lib/citations';
import { SourceInspector } from './SourceInspector';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(async () => {
  // Radix schedules the dialog's focus restoration on the next task. Keep CustomEvent
  // and the rest of this DOM alive until that callback has run.
  await new Promise(resolve => setTimeout(resolve, 0));
  restoreDom?.();
});

const mountedRoots: Array<{ root: ReturnType<typeof createRoot>; container: HTMLElement }> = [];

afterEach(async () => {
  for (const { root, container } of mountedRoots.splice(0)) {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  }
});

const MESSAGE: Message = {
  id: 'm1',
  role: 'assistant',
  content: '',
  timestamp: 0,
  toolCalls: [
    { id: 'get_quote-1', toolName: 'get_quote', args: { symbol: 'aapl.us' }, startedAt: 1, completedAt: 2, status: 'success' },
  ],
  financialEvidence: [{
    schemaVersion: 'financial-evidence/v1',
    normalizationVersion: 'trail-normalization/v1',
    id: 'fe_abc123',
    sessionId: 's',
    runId: 'r',
    toolCallId: 'get_quote-1',
    toolName: 'get_quote',
    kind: 'quote',
    capabilityId: 'market.quote',
    provider: 'longbridge',
    query: {},
    values: [{ metric: 'lastPrice', originalValue: 182.31, normalizedValue: 182.31, currency: 'USD' }],
    retrievedAt: 1700000000000,
    stale: false,
    cacheHit: false,
    resultSnapshot: {},
    resultHash: 'sha256:deadbeef',
    lineage: [{ kind: 'provider', description: 'Retrieved market.quote from longbridge.' }],
  }],
};

const ANSWER = `AAPL last traded at 182.31 USD.⟦cite:get_quote-1⟧ More text.`;
const FABRICATED = `Claim.⟦cite:made-up-id⟧`;

async function renderElement(element: React.ReactElement): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const i18n = makeAnswerBlockTestI18n('en-US');
  await act(async () => {
    root.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
  });
  mountedRoots.push({ root, container });
  return container;
}

describe('AnswerContent citations', () => {
  it('keeps punctuation and citations in the same paragraph, numbered list and financial table', async () => {
    const content = [
      '**来源**：财务报表⟦cite:get_quote-1⟧；合并口径⟦cite:get_quote-1⟧。',
      '',
      '3. 现金流**增长⟦cite:get_quote-1⟧**。',
      '4. 查看附注。',
      '',
      '| 指标 | 金额 | 同比 | 口径 |',
      '| --- | --- | ---: | :--- |',
      '| 营收 | **1,234.50**⟦cite:get_quote-1⟧ | +12.3% | 2026 |',
      '| 利润 | — | -0.25% | 2025 |',
    ].join('\n');
    const container = await renderElement(
      <AnswerContent content={content} message={MESSAGE} focused onOpenSource={() => {}} />
    );
    expect(container.querySelectorAll('p')).toHaveLength(1);
    expect(container.querySelector('p')?.textContent).toBe('来源：财务报表1；合并口径1。');
    expect(container.querySelector('ol')?.start).toBe(3);
    expect(container.querySelectorAll('ol li')).toHaveLength(2);
    expect(container.querySelector('li strong button')?.textContent).toBe('1');
    expect(container.querySelector('td button')?.textContent).toBe('1');
    const table = container.querySelector('table')!;
    expect(table.querySelectorAll('th')[1].style.textAlign).toBe('right');
    expect(table.querySelectorAll('td')[1].style.textAlign).toBe('right');
    expect(table.querySelectorAll('td')[2].style.textAlign).toBe('right');
    expect(table.querySelectorAll('td')[3].style.textAlign).toBe('left');
    expect(tableForClipboard(table)).toBe('指标\t金额\t同比\t口径\n营收\t1,234.50\t+12.3%\t2026\n利润\t—\t-0.25%\t2025');
    const copy = answerForClipboard(content, container, collectCitationSources(MESSAGE));
    expect(copy).toContain('财务报表[1]；合并口径[1]。');
    expect(copy).toContain('**1,234.50**[1]');
    expect(copy).not.toContain('⟦cite:');
  });

  it('leaves literal code alone and never puts a source button inside a link', async () => {
    const content = [
      '`⟦cite:get_quote-1⟧` or [⟦cite:get_quote-1⟧](https://example.org)',
      '', '```text', '⟦cite:get_quote-1⟧', '```',
    ].join('\n');
    const container = await renderElement(
      <AnswerContent content={content} message={MESSAGE} focused onOpenSource={() => {}} />
    );
    expect(container.querySelectorAll('[data-citation-id]')).toHaveLength(0);
    expect(container.querySelector('p code')?.textContent).toBe('⟦cite:get_quote-1⟧');
    expect(container.querySelector('pre code')?.textContent).toBe('⟦cite:get_quote-1⟧');
    expect(container.querySelector('a button')).toBeNull();
    expect(container.querySelectorAll('[data-testid="copy-code"]')).toHaveLength(1);
  });

  it('does not number or rewrite citation examples inside code, links, or fences when copying', async () => {
    const message: Message = {
      ...MESSAGE,
      toolCalls: [
        ...MESSAGE.toolCalls!,
        { id: 'get_news-2', toolName: 'get_news', args: { symbol: 'aapl.us' }, startedAt: 1, completedAt: 2, status: 'success' },
      ],
    };
    const content = [
      '`⟦cite:get_quote-1⟧`', '', '新闻出处 ⟦cite:get_news-2⟧', '',
      '[⟦cite:get_quote-1⟧](https://example.org)', '', '```md', '⟦cite:get_quote-1⟧', '```',
    ].join('\n');
    const container = await renderElement(
      <AnswerContent content={content} message={message} focused onOpenSource={() => {}} />
    );
    const chips = Array.from(container.querySelectorAll('[data-citation-id]'));
    expect(chips.map(chip => chip.textContent)).toEqual(['1']);
    expect(chips[0].getAttribute('data-citation-id')).toBe('get_news-2');
    const copy = answerForClipboard(content, container, collectCitationSources(message));
    expect(copy.split('\n')[0]).toBe('`⟦cite:get_quote-1⟧`');
    expect(copy).toContain('新闻出处 [1]');
    expect(copy).not.toContain('[?]');
    expect(copy.match(/^\[\d+\] /gm)).toHaveLength(1);
  });

  it('does not pair a stray backtick across paragraphs with a later one', async () => {
    const message: Message = {
      ...MESSAGE,
      toolCalls: [
        ...MESSAGE.toolCalls!,
        { id: 'get_news-2', toolName: 'get_news', args: { symbol: 'aapl.us' }, startedAt: 1, completedAt: 2, status: 'success' },
      ],
    };
    const content = ['单个反引号 ` 起始', '', '新闻出处 ⟦cite:get_news-2⟧', '', '收尾 `代码`'].join('\n');
    const container = await renderElement(
      <AnswerContent content={content} message={message} focused onOpenSource={() => {}} />
    );
    const chips = Array.from(container.querySelectorAll('[data-citation-id]'));
    expect(chips.map(chip => chip.textContent)).toEqual(['1']);
    const copy = answerForClipboard(content, container, collectCitationSources(message));
    expect(copy).toContain('新闻出处 [1]');
  });

  it('keeps a double-backtick code span with an inner single backtick as literal, numbering news from 1', async () => {
    const message: Message = {
      ...MESSAGE,
      toolCalls: [
        ...MESSAGE.toolCalls!,
        { id: 'get_news-2', toolName: 'get_news', args: { symbol: 'aapl.us' }, startedAt: 1, completedAt: 2, status: 'success' },
      ],
    };
    const content = ['``a ` ⟦cite:get_quote-1⟧ b``', '', '新闻出处 ⟦cite:get_news-2⟧'].join('\n');
    const container = await renderElement(
      <AnswerContent content={content} message={message} focused onOpenSource={() => {}} />
    );
    const chips = Array.from(container.querySelectorAll('[data-citation-id]'));
    expect(chips.map(chip => chip.textContent)).toEqual(['1']);
    expect(chips[0].getAttribute('data-citation-id')).toBe('get_news-2');
    const copy = answerForClipboard(content, container, collectCitationSources(message));
    expect(copy.split('\n')[0]).toBe('``a ` ⟦cite:get_quote-1⟧ b``');
    expect(copy).toContain('新闻出处 [1]');
    expect(copy).not.toContain('[?]');
    expect(copy.match(/^\[\d+\] /gm)).toHaveLength(1);
  });

  it('keeps partial streamed tool IDs out of the reply and numbers a completed citation before it is clickable', async () => {
    const view = (content: string) => <AnswerContent content={content} sourceIndex={collectCitationSources(MESSAGE)} streaming />;
    const pending = await renderElement(view('变化⟦cite:get_quo'));
    expect(pending.textContent).toBe('变化');
    const ready = await renderElement(view('变化⟦cite:get_quote-1⟧。'));
    expect(ready.querySelector('p')?.textContent).toBe('变化1。');
    expect(ready.querySelector('button')).toBeNull();
  });

  it('renders resolved markers as numbered clickable chips', async () => {
    let clicked: string | undefined;
    const container = await renderElement(
      <AnswerContent
        content={ANSWER}
        message={MESSAGE}
        onOpenSource={(sourceId) => {
          clicked = sourceId;
        }}
      />
    );
    const chip = container.querySelector('[data-citation-id="get_quote-1"]');
    expect(chip).not.toBeNull();
    expect(chip?.getAttribute('data-citation-resolved')).toBe('true');
    expect(chip?.textContent).toBe('1');
    expect(chip?.tagName).toBe('BUTTON');
    expect(chip?.getAttribute('type')).toBe('button');
    expect(chip?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(chip?.getAttribute('aria-label')).toContain('get_quote-1');
    expect((chip as HTMLElement).tabIndex).toBeGreaterThanOrEqual(0);
    await act(async () => {
      chip?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(clicked).toBe('get_quote-1');
  });

  it('degrades fabricated markers to muted non-clickable chips', async () => {
    const container = await renderElement(<AnswerContent content={FABRICATED} message={MESSAGE} />);
    const chip = container.querySelector('[data-citation-id="made-up-id"]');
    expect(chip).not.toBeNull();
    expect(chip?.getAttribute('data-citation-resolved')).toBeNull();
    expect(chip?.textContent).toBe('?');
  });

  it('renders markers muted while streaming (no message context)', async () => {
    const container = await renderElement(<AnswerContent content={ANSWER} />);
    const chip = container.querySelector('[data-citation-id="get_quote-1"]');
    expect(chip).not.toBeNull();
    expect(chip?.getAttribute('data-citation-resolved')).toBeNull();
  });

  it('numbers a block evidence id and an inline marker in one space', async () => {
    const block = [
      '```trail-block',
      JSON.stringify({
        version: 1,
        type: 'metric_grid',
        evidenceIds: ['get_quote-1'],
        metrics: [{ label: 'Last', value: 182.31, unit: 'price', currency: 'USD' }],
      }),
      '```',
    ].join('\n');
    const content = `Price.⟦cite:get_quote-1⟧\n\n${block}`;
    let opened = '';
    const container = await renderElement(<AnswerContent content={content} message={MESSAGE}
      onOpenSource={id => { opened = id; }} />);
    const chip = container.querySelector('[data-citation-id="get_quote-1"]');
    const evidence = container.querySelector('[data-evidence-id="get_quote-1"]');
    expect(chip?.textContent).toBe('1');
    expect(evidence?.textContent).toBe('[1]');
    await act(async () => (evidence as HTMLButtonElement).click());
    expect(opened).toBe('get_quote-1');
    const legacy = await renderElement(<AnswerContent content={block} />);
    const unbound = legacy.querySelector('[data-evidence-id="get_quote-1"]');
    expect(unbound?.textContent).toBe('get_quote-1');
    expect(unbound?.tagName).toBe('SPAN');
  });
});

describe('SourceInspector', () => {
  it('lists sources grouped by kind and expands the financial envelope', async () => {
    const container = await renderElement(<SourceInspector message={MESSAGE} onClose={() => {}} />);
    expect(container.querySelector('[data-testid="source-inspector"]')).not.toBeNull();
    const row = container.querySelector('[data-source-id="get_quote-1"]');
    expect(row).not.toBeNull();
    expect(container.textContent).toContain('fe_abc123');
    expect(container.textContent).toContain('Retrieved market.quote from longbridge.');
    expect(container.textContent).toContain('sha256:deadbeef');
  });

  it('explains missing envelopes instead of inventing provenance', async () => {
    const message: Message = {
      ...MESSAGE,
      toolCalls: [{ id: 'get_news-1', toolName: 'get_news', args: {}, startedAt: 1, status: 'success' }],
      financialEvidence: undefined,
    };
    const container = await renderElement(<SourceInspector message={message} onClose={() => {}} />);
    expect(container.textContent).toContain('get_news-1');
    expect(container.querySelector('[data-testid="source-details"]')?.textContent).not.toContain('fe_');
  });

  it('marks the selected source row and exposes snapshot disclosure state', async () => {
    const container = await renderElement(<SourceInspector message={MESSAGE} onClose={() => {}} />);
    const row = container.querySelector('[data-source-id="get_quote-1"]');
    expect(row?.getAttribute('aria-current')).toBe('true');

    const snapshotToggle = container.querySelector(
      '[data-testid="source-snapshot-toggle"]'
    );
    expect(snapshotToggle?.getAttribute('aria-expanded')).toBe('false');
    await act(async () => {
      (snapshotToggle as HTMLElement).click();
    });
    expect(snapshotToggle?.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('#source-snapshot')).not.toBeNull();
  });

  it('moves aria-current when the user selects another source row', async () => {
    const message: Message = {
      ...MESSAGE,
      toolCalls: [
        { id: 'get_news-1', toolName: 'get_news', args: {}, startedAt: 1, status: 'success' },
        { id: 'get_filing-1', toolName: 'get_filing_document', args: {}, startedAt: 2, status: 'success' },
      ],
      financialEvidence: undefined,
    };
    const container = await renderElement(<SourceInspector message={message} onClose={() => {}} />);
    const first = container.querySelector('[data-source-id="get_news-1"]');
    const second = container.querySelector('[data-source-id="get_filing-1"]');
    expect(first?.getAttribute('aria-current')).toBe('true');
    expect(second?.getAttribute('aria-current')).toBeNull();

    await act(async () => {
      second?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(second?.getAttribute('aria-current')).toBe('true');
    expect(first?.getAttribute('aria-current')).toBeNull();
  });
});
