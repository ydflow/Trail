import { describe, expect, it } from 'bun:test';
import { createStore } from 'jotai';
import type { Message, SessionMeta } from '@finagent/core';
import { focusHistoryAtom } from './assistantAtoms';
import { messagesAtomFamily, sessionDraftAtomFamily, sessionsAtom } from './sessionAtoms';

const session = (title = 'New Session'): SessionMeta =>
  ({ id: 's1', title, status: 'idle', createdAt: 1, updatedAt: 1, messageCount: 0 });
const user = (content: string): Message => ({ id: 'm1', role: 'user', content, timestamp: 1 });
const hasLoneSurrogate = (text: string) => /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(text);

function preview(setup: { title?: string; draft?: string; messages?: Message[] }) {
  const store = createStore();
  store.set(sessionsAtom, [session(setup.title)]);
  if (setup.draft !== undefined) store.set(sessionDraftAtomFamily('s1'), setup.draft);
  if (setup.messages) store.set(messagesAtomFamily('s1'), setup.messages);
  return { store, preview: store.get(focusHistoryAtom)[0]!.preview };
}

describe('focusHistoryAtom preview', () => {
  const split = '甲'.repeat(47) + '📊分析';

  it.each([
    ['draft', { draft: split }],
    ['first user message', { messages: [user(split)] }],
  ])('never ends on half an emoji from the %s', (_source, setup) => {
    const { preview: text } = preview(setup);
    expect(hasLoneSurrogate(text)).toBe(false);
    expect(text).toBe('甲'.repeat(47));
  });

  it('keeps an emoji that fits and drops a joined emoji sequence whole', () => {
    expect(preview({ draft: '甲'.repeat(46) + '📊分析' }).preview).toBe('甲'.repeat(46) + '📊');
    expect(preview({ draft: 'a'.repeat(44) + '👨‍👩‍👧' }).preview).toBe('a'.repeat(44));
  });

  it('keeps the 48 character cap, whitespace handling, message priority and manual names', () => {
    expect(preview({ draft: '甲'.repeat(60) }).preview).toBe('甲'.repeat(48));
    expect(preview({ draft: '  Check\n\n' + 'x'.repeat(60) }).preview).toBe('Check ' + 'x'.repeat(42));
    expect(preview({ draft: 'draft', messages: [user('  from\tmessage  ')] }).preview).toBe('from message');
    expect(preview({ title: 'Kept 📊 name', draft: split }).preview).toBe('Kept 📊 name');
  });

  it('leaves the stored draft and message untouched', () => {
    const { store } = preview({ draft: split, messages: [user(split)] });
    expect(store.get(sessionDraftAtomFamily('s1'))).toBe(split);
    expect(store.get(messagesAtomFamily('s1'))[0]!.content).toBe(split);
  });
});
