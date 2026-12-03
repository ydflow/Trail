import React, { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bookmark, Trash2 } from 'lucide-react';
import type { FinagentClient } from '../../client';

type MemoryClient = NonNullable<FinagentClient['memory']>;
type Notes = Awaited<ReturnType<MemoryClient['list']>>;

/** The parent keys this disclosure by symbol so pending work and drafts stay with their security. */
export function ResearchMemoryPanel({ memory, symbol }: { memory: MemoryClient; symbol: string }) {
  const { t } = useTranslation();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'disabled' | 'failed'>('idle');
  const [notes, setNotes] = useState<Notes>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const [notice, setNotice] = useState<'saved' | 'deleted' | 'saveFailed' | 'deleteFailed' | null>(null);

  async function load() {
    setStatus('loading');
    setNotice(null);
    try {
      if (!(await memory.status()).enabled) {
        setStatus('disabled');
        return;
      }
      setNotes(await memory.list(symbol));
      setStatus('ready');
    } catch {
      setStatus('failed');
    }
  }

  async function save() {
    const text = draft.trim();
    if (!text || writing.current) return;
    writing.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await memory.remember(symbol, text);
      setDraft('');
      await load();
      setNotice('saved');
    } catch {
      setNotice('saveFailed');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  async function forget(id: string) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await memory.forget(symbol, id);
      setNotes((current) => current.filter((note) => note.id !== id));
      setNotice('deleted');
    } catch {
      setNotice('deleteFailed');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-foreground/70 hover:text-accent"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t('agent.memory.title', { symbol })}
        onClick={() => {
          setOpen(!open);
          if (!open && !busy && status !== 'loading') void load();
        }}
      >
        <Bookmark size={13} aria-hidden="true" />{t('agent.memory.button')}
      </button>
      {open && (
        <section id={panelId} aria-label={t('agent.memory.title', { symbol })} className="w-full max-h-[38vh] overflow-y-auto rounded-lg border border-border bg-surface-muted p-3 text-left text-xs text-foreground">
          <h3 className="mb-1.5 font-semibold">{t('agent.memory.title', { symbol })}</h3>
          {status === 'loading' && <p role="status">{t('agent.memory.loading')}</p>}
          {status === 'disabled' && <p className="break-words text-foreground/70">{t('agent.memory.setup')}</p>}
          {status === 'failed' && (
            <div role="alert">
              {t('agent.memory.loadFailed')}{' '}
              <button type="button" className="text-accent underline" onClick={() => void load()}>{t('agent.runtime.retry')}</button>
            </div>
          )}
          {status === 'ready' && (
            <>
              <p className="mb-2 leading-relaxed text-foreground/70">{t('agent.memory.explanation')}</p>
              {notes.length ? (
                <ul className="mb-2 divide-y divide-border">
                  {notes.map((note) => (
                    <li key={note.id} className="flex items-start gap-2 py-1">
                      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{note.text}</span>
                      <button type="button" disabled={busy} onClick={() => void forget(note.id)} className="rounded p-1 text-foreground/65 hover:text-destructive" aria-label={t('agent.memory.deleteNote', { text: note.text })}>
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="mb-2 text-foreground/60">{t('agent.memory.empty')}</p>}
              <label className="block">
                {t('agent.memory.field')}
                <textarea value={draft} onChange={(event) => setDraft(event.target.value)} disabled={busy} maxLength={2000} rows={2} placeholder={t('agent.memory.placeholder')} className="mac-input mt-1 block w-full resize-y p-2 text-xs" />
              </label>
              <button type="button" disabled={busy || !draft.trim()} onClick={() => void save()} className="mac-primary-button mt-2 rounded px-3 py-1.5 font-medium disabled:opacity-45">{t('agent.memory.save')}</button>
            </>
          )}
          {busy && status === 'ready' && <p role="status" className="mt-1.5">{t('agent.memory.updating')}</p>}
          {notice && <p role="status" className="mt-1.5">{t('agent.memory.' + notice)}</p>}
        </section>
      )}
    </>
  );
}
