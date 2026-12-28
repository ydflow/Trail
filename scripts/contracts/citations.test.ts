import { expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseCitationSegments, type Message } from '@finagent/core';
import { MessageRepository } from '../../packages/shared/src/storage/message-repository';
import { JsonFileStore } from '../../packages/shared/src/storage/json-file-store';
import { assignCitationNumbers, collectCitationSources } from '../../packages/ui/src/lib/citations';
import { agent as zh } from '../../packages/i18n/src/locales/zh-CN/agent';
import { agent as en } from '../../packages/i18n/src/locales/en-US/agent';

it('reconstructs stable numbering from saved messages without persisting derived citation state', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'citation-test-'));
  try {
    const msg: Message = {
      role: 'assistant', id: 'a', timestamp: 5,
      content: '价格⟦cite:q⟧ 消息⟦cite:n⟧ 失败⟦cite:e⟧ 未知⟦cite:x⟧ 重复⟦cite:q⟧',
      toolCalls: ['n', 'q', 'e'].map(id => ({
        id, args: {}, startedAt: 1, toolName: id === 'n' ? 'get_news' : 'get_quote',
        status: id === 'e' ? 'error' : 'success',
      })),
    };
    const numbers = (message: Message) => {
      const { byId } = collectCitationSources(message);
      const order = parseCitationSegments(message.content).flatMap(s =>
        s.kind === 'citation' && byId.has(s.sourceId) ? [s.sourceId] : []);
      return [...assignCitationNumbers(order, [])];
    };
    await new MessageRepository(new JsonFileStore(dir)).append('session', msg);
    const [reloaded] = await new MessageRepository(new JsonFileStore(dir)).list('session');
    expect(reloaded).toEqual(msg);
    expect(numbers(msg)).toEqual([['q', 1], ['n', 2]]);
    expect(numbers(reloaded)).toEqual(numbers(msg));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('keeps source and citation labels aligned, including required placeholders', () => {
  const labels = (value: unknown): unknown => typeof value === 'string'
    ? (value.trim() ? value.match(/{{[^}]+}}/g)?.sort() ?? [] : null)
    : Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, labels(v)]));
  for (const section of ['citation', 'sources'] as const) expect(labels(zh[section])).toEqual(labels(en[section]));
  for (const locale of [zh, en]) {
    expect(locale.citation.openSource).toContain('{{id}}');
    expect(locale.sources.count).toContain('{{count}}');
    expect(locale.sources.kind.news).toContain('{{count}}');
  }
});
