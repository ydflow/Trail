import React, { useEffect, useId, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ListEnd, Pencil, X } from 'lucide-react';
import { type FollowUp, activeSessionIdAtom, editingFollowUpAtomFamily, followUpsAtomFamily, lastRunSummaryAtom, pendingRunContextAtom, sessionInteractionLockedAtom } from '../../atoms';
import { focusContextAtom, sameContext } from '../../atoms/assistantAtoms';
import { sendQuestionAtom } from '../../atoms/assistantSend';
import { useFinagentClient } from '../../client';

// Keep accepted follow-ups running across layout changes. A different selection,
// a stop, a failed run, or an edit must never start the next request.
export function FollowUpDispatch() {
  const sessionId = useAtomValue(activeSessionIdAtom) ?? '';
  const client = useFinagentClient();
  const context = useAtomValue(focusContextAtom);
  const [{ items, after }, setQueue] = useAtom(followUpsAtomFamily(sessionId));
  const last = useAtomValue(lastRunSummaryAtom);
  const pending = useAtomValue(pendingRunContextAtom);
  const locked = useAtomValue(sessionInteractionLockedAtom);
  const editing = useAtomValue(editingFollowUpAtomFamily(sessionId));
  const send = useSetAtom(sendQuestionAtom);
  const first = items[0];
  const changed = items.some(item => !sameContext(item.context, context));

  useEffect(() => {
    if (!first || !after || pending) return;
    if (changed || last?.sessionId !== sessionId || last.runId !== after || ['failed', 'cancelled'].includes(last.status)) {
      setQueue(value => ({ ...value, after: null }));
      return;
    }
    if (editing || locked || last.status !== 'completed') return;
    const timer = setTimeout(() => {
      void send({ client, sessionId, after, queuedId: first.id, text: first.text, context: first.context });
    }, 250);
    return () => clearTimeout(timer);
  }, [after, changed, client, editing, first, last, locked, pending, send, sessionId, setQueue]);

  return null;
}

export function FollowUps({ sessionId, running }: { sessionId: string; running: boolean }) {
  const { t } = useTranslation();
  const promptIdPrefix = useId();
  const client = useFinagentClient();
  const context = useAtomValue(focusContextAtom);
  const [queue, setQueue] = useAtom(followUpsAtomFamily(sessionId));
  const { items, after } = queue;
  const pending = useAtomValue(pendingRunContextAtom);
  const locked = useAtomValue(sessionInteractionLockedAtom);
  const send = useSetAtom(sendQuestionAtom);
  const [editing, edit] = useAtom(editingFollowUpAtomFamily(sessionId));
  const changed = items.some(item => !sameContext(item.context, context));
  const first = items[0];

  const [removed, setRemoved] = useState<{ item: FollowUp; index: number } | null>(null);
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), 10_000);
    return () => clearTimeout(timer);
  }, [removed]);
  if (!first && !removed) return null;
  return <section className="focus-queue" data-testid="follow-ups">
    {removed && <div role="status">
      <span>{t('navigation.focus.removedDraft')}</span>
      <button type="button" disabled={!!pending} onClick={() => {
        const restored = items.slice();
        restored.splice(removed.index, 0, removed.item);
        setQueue({ items: restored, after: sameContext(removed.item.context, context) ? after : null });
        setRemoved(null);
      }}>{t('navigation.focus.undo')}</button>
    </div>}
    {first && <header><ListEnd size={15} />
      <span role="status">{t(changed ? 'navigation.focus.stale' : after ? 'navigation.focus.queueLabel' : 'navigation.focus.paused')}</span>
      {!running && !after && !editing && !changed && <button disabled={locked} type="button"
        onClick={() => void send({ client, sessionId, queuedId: first.id, text: first.text, context: first.context })}>
        {t('navigation.focus.sendNext')}
      </button>}
    </header>}
    {items.map(item => editing?.id === item.id ? <form key={item.id} onSubmit={event => {
      event.preventDefault();
      if (!editing.text.trim()) return;
      setQueue({ ...queue, items: items.map(entry => entry === item ? { ...entry, context, text: editing.text.trim() } : entry) });
      edit(null);
    }}>
      <textarea autoFocus value={editing.text} aria-label={t('navigation.focus.edit')}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Escape') { e.preventDefault(); edit(null); }
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); }
        }} onChange={e => edit({ ...editing, text: e.target.value })} />
      <button type="submit" disabled={!editing.text.trim()}>{t(sameContext(item.context, context) ? 'common.save' : 'navigation.focus.review')}</button>
      <button type="button" onClick={() => edit(null)}>{t('common.cancel')}</button>
    </form> : <div key={item.id}>
      <span id={`${promptIdPrefix}-${item.id}`} title={item.text}>{item.text}</span>
      <button type="button" disabled={!!pending} aria-label={t('navigation.focus.edit')} aria-describedby={`${promptIdPrefix}-${item.id}`} title={t('navigation.focus.edit')} onClick={() => edit(item)}><Pencil size={14} /></button>
      <button type="button" disabled={!!pending} aria-label={t('navigation.focus.withdraw')} aria-describedby={`${promptIdPrefix}-${item.id}`} title={t('navigation.focus.withdraw')} onClick={() => {
        setRemoved({ item, index: items.indexOf(item) });
        const remaining = items.filter(entry => entry !== item);
        setQueue({ items: remaining, after: remaining.length ? after : null });
      }}><X size={15} /></button>
    </div>)}
  </section>;
}
