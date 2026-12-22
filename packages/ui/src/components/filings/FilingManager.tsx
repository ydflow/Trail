import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, FileUp, FolderOpen, RotateCcw, Trash2 } from 'lucide-react';
import type { FilingCommand, FilingDocument, FilingJob, FilingReference, FilingTicket } from '@finagent/core';
import { Dialog } from '../primitives/Dialog';
import { FilingTitle, FilingViewer } from './FilingViewer';
import { type FilingsClient, issue, issueKey, send, toggleReference, validSymbol } from './filings';

type Import = Extract<FilingCommand, { action: 'import' }>;

function Ticket({ file, order, symbol, busy, discard, enqueue }: {
  file: FilingTicket;
  order: number;
  symbol: string;
  busy: boolean;
  discard: () => void;
  enqueue: (command: Import) => void;
}) {
  const { t } = useTranslation();
  const [ticker, change] = useState(symbol);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [period, setPeriod] = useState('');
  const [consent, allow] = useState(false);
  const valid = validSymbol(ticker) && !!date && !!period && consent;
  return <form className="tf-card" data-testid="filing-ticket" data-name={file.name} data-order={order} onSubmit={event => {
    event.preventDefault();
    if (valid && !busy) enqueue({
      action: 'import', ticket: file.ticket, symbol: ticker, period, published: date + (time ? 'T' + time : ''),
    });
  }}>
    <strong>{file.name} · {Math.ceil(file.bytes / 1024)} KB</strong>
    <fieldset className="tf-fields" disabled={busy}>
      <label>{t('filings.company')}<input data-testid="filing-symbol" placeholder="600519.SH"
        value={ticker} required onChange={e => change(e.target.value.trim().toUpperCase())} /></label>
      <label>{t('filings.period')}<input type="date" data-testid="filing-period" value={period}
        required onChange={e => setPeriod(e.target.value)} /></label>
      <label>{t('filings.date')}<input type="date" data-testid="filing-disclosure" value={date}
        required onChange={e => setDate(e.target.value)} /></label>
      <label>{t('filings.time')}<input type="time" data-testid="filing-time" value={time}
        onChange={e => setTime(e.target.value)} /></label>
    </fieldset>
    <div className="tf-actions">
      <label><input type="checkbox" data-testid="filing-consent" checked={consent} required disabled={busy}
        onChange={e => allow(e.target.checked)} />{t('filings.consent')}</label>
      <button type="button" className="td-outline" disabled={busy} data-testid="filing-discard"
        onClick={discard}>{t('common.cancel')}</button>
      <button type="submit" className="td-primary" disabled={!valid || busy} data-testid="filing-import">
        {t('filings.import')}
      </button>
    </div>
  </form>;
}

function active(job: FilingJob) {
  return job.state === 'queued' || job.state === 'parsing';
}

interface Props {
  api: FilingsClient;
  symbol: string;
  initialFiles?: File[];
  refs: FilingReference[];
  change: (refs: FilingReference[]) => void;
  close: () => void;
  company: boolean;
}

export function FilingManager({ api, symbol, initialFiles, refs, change, close, company }: Props) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState(symbol);
  const [selected, open] = useState<string>();
  const [removing, confirm] = useState<string>();
  const [tickets, showTickets] = useState<FilingTicket[]>([]);
  const [documents, showDocuments] = useState<FilingDocument[]>([]);
  const [unreadable, setUnreadable] = useState(0);
  const [jobs, showJobs] = useState<FilingJob[]>([]);
  const [busy, lock] = useState(false);
  const [loading, wait] = useState(false);
  const [failure, fail] = useState('');
  const [version, refresh] = useState(0);
  const alive = useRef(true);
  const pending = useRef(new Set<string>());
  const handling = useRef(false);
  const reload = () => refresh(value => value + 1);
  const errorLabel = (code: string) => t(code, t('filings.FILING_IO'));

  useEffect(() => {
    alive.current = true;
    const grants = pending.current;
    return () => {
      alive.current = false;
      if (grants.size) void send(api, { action: 'release', tickets: [...grants] }).catch(() => {});
      grants.clear();
    };
  }, [api]);

  useEffect(() => {
    let disposed = false;
    let timer: number;
    if (!validSymbol(filter) || selected) return;
    wait(true);
    async function list() {
      try {
        const result = await send(api, { action: 'list', symbol: filter });
        if (disposed) return;
        showDocuments(result.documents ?? []);
        setUnreadable(result.unreadableEntries ?? 0);
        showJobs(result.jobs ?? []);
        if (result.jobs?.some(active)) timer = window.setTimeout(list, 400);
      } catch (error) {
        if (!disposed) {
          showDocuments([]);
          setUnreadable(0);
          showJobs([]);
          fail(issue(error));
        }
      } finally {
        if (!disposed) wait(false);
      }
    }
    void list();
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [api, filter, selected, version]);

  async function perform(input: FilingCommand | File[]) {
    if (handling.current) return;
    handling.current = true;
    lock(true);
    fail('');
    try {
      const result = await send(api, input);
      const added = result.tickets ?? [];
      if (!alive.current) {
        if (added.length) await send(api, { action: 'release', tickets: added.map(file => file.ticket) });
        return;
      }
      if (added.length) {
        added.forEach(file => pending.current.add(file.ticket));
        showTickets(current => [...current, ...added]);
      }
      if (Array.isArray(input)) return;
      if (input.action === 'import' || input.action === 'release') {
        const consumed = input.action === 'import' ? [input.ticket] : input.tickets;
        consumed.forEach(ticket => pending.current.delete(ticket));
        showTickets(current => current.filter(file => !consumed.includes(file.ticket)));
        if (input.action === 'import') setFilter(input.symbol);
      } else if (input.action === 'delete') {
        confirm(undefined);
        showDocuments(current => current.filter(doc => doc.id !== input.documentId));
        change(refs.filter(ref => ref.documentId !== input.documentId));
      }
      const job = result.job;
      if (job) showJobs(current => [job, ...current.filter(item => item.id !== job.id)]);
      reload();
    } catch (error) { if (alive.current) fail(issue(error)); }
    finally { handling.current = false; if (alive.current) lock(false); }
  }

  useEffect(() => {
    if (initialFiles?.length) void perform(initialFiles);
  }, [initialFiles]);

  const filtered = documents.filter(doc => doc.symbol === filter);
  const queue = jobs.filter(job => job.symbol === filter);
  const toggle = company && filter === symbol ? (ref: FilingReference) => change(toggleReference(refs, ref)) : undefined;
  const done = () => { if (!busy) close(); };
  return <Dialog open onClose={done} title={t('filings.library')} className="tf-dialog">
    <div data-testid="filing-manager" className="tf-manager">
      <header className="tf-actions">
        {selected ? <button className="td-link" data-testid="filing-back" onClick={() => open(undefined)}>
          <ChevronLeft size={16} />{t('filings.back')}
        </button> : <label>{t('filings.company')}<input value={filter} placeholder="600519.SH"
          data-testid="filing-filter" disabled={busy} onChange={e => {
            setFilter(e.target.value.trim().toUpperCase());
            confirm(undefined); fail(''); showDocuments([]); showJobs([]); setUnreadable(0);
          }} /></label>}
        <span className="td-flex" />
        <span>{t('filings.chosen', { count: refs.length })}</span>
        <button className="td-outline" data-testid="filing-close" disabled={busy} onClick={done}>{t('filings.done')}</button>
      </header>
      {selected
        ? <FilingViewer key={selected} documentId={selected} symbol={filter} editing={{ refs, toggle }} close={done} />
        : <>
          <div className="tf-drop" data-testid="filing-drop" onDragOver={event => event.preventDefault()}
            onDrop={event => {
              event.preventDefault();
              event.stopPropagation();
              const files = Array.from(event.dataTransfer.files);
              if (files.length && !busy) void perform(files);
            }}>
            <FileUp size={29} />
            <div><b>{t('filings.drop')}</b><p>{t('filings.limitFiles')}</p></div>
            <button className="td-primary" data-testid="filing-pick" disabled={busy} onClick={() => void perform({ action: 'pick' })}>
              <FolderOpen size={16} />{t('filings.pick')}
            </button>
          </div>
          {failure && <p className="tf-error" role="alert">{errorLabel(failure)}
            <button className="td-link" onClick={() => { fail(''); reload(); }}>{t('filings.refresh')}</button>
          </p>}
          {tickets.length > 0 && <p className="tf-hint">{t('filings.metadata')}</p>}
          {tickets.map((file, i) => <Ticket key={file.ticket} file={file} order={i + 1} symbol={filter} busy={busy}
            discard={() => void perform({ action: 'release', tickets: [file.ticket] })}
            enqueue={command => void perform(command)} />)}
          {!validSymbol(filter) ? <p className="tf-hint">{t('filings.chooseSymbol')}</p> : <>
            {queue.length > 0 && <div aria-live="polite">
              <h3>{t('filings.queue')}</h3>
              {queue.map(job => <div className="tf-job" key={job.id} data-testid="filing-job" data-state={job.state} data-job-id={job.id}>
                <span>{job.name}</span><b>{t('filings.state.' + job.state)}</b>
                {job.error && <span className="tf-warning">{errorLabel(issueKey(job.error))}</span>}
                {active(job) && <>
                  {job.total > 0 && <><progress max={job.total} value={job.page} />{job.page} / {job.total}</>}
                  <button className="td-link" data-testid="filing-cancel" disabled={busy}
                    onClick={() => void perform({ action: 'cancel', jobId: job.id })}>{t('common.cancel')}</button>
                </>}
                {job.state === 'failed' && <button className="td-link" disabled={busy} data-testid="filing-retry"
                  onClick={() => void perform({ action: 'retry', jobId: job.id })}><RotateCcw size={15} />{t('filings.retry')}</button>}
              </div>)}
            </div>}
            <h3>{t('filings.files', { count: filtered.length })}</h3>
            {unreadable > 0 && <p className="tf-warning" role="status" data-testid="filing-unreadable">
              {t('filings.unreadableEntries', { count: unreadable })}
            </p>}
            {!filtered.length && !failure && <p className="tf-hint">{t(loading ? 'filings.loading' : 'filings.empty')}</p>}
            {filtered.map(doc => {
              const duplicate = filtered.some(other => other.id !== doc.id && other.name === doc.name && other.published === doc.published);
              const target = `${doc.name} · ${t('filings.publishedAt', { date: doc.published.replace('T', ' ') })}${duplicate ? ` · SHA-256 ${doc.hash.slice(0, 12)}` : ''}`;
              const deleteLabel = t('filings.delete', { target });
              return <div key={doc.id} className="tf-card" data-testid="filing-document" data-document-id={doc.id}>
                <div className="tf-actions"><FilingTitle doc={doc} />
                  <button className="td-link" data-testid="filing-open" disabled={busy} onClick={() => { confirm(undefined); open(doc.id); }}>
                    {t('filings.open')}
                  </button>
                  <button className="td-icon" data-testid="filing-delete" title={deleteLabel} disabled={busy}
                    aria-label={deleteLabel} onClick={() => confirm(doc.id)}><Trash2 size={16} /></button>
                </div>
                <p className="tf-hint" title={doc.hash}>
                  {t('filings.details', { pages: doc.pageCount, count: doc.segmentCount })} · SHA-256 {doc.hash.slice(0, 12)}
                </p>
                {doc.warnings.map(code => <p key={code} className="tf-warning">{t(issueKey(code), t('filings.review'))}</p>)}
                {removing === doc.id && <div role="alert" className="tf-actions tf-error">
                  <span>{t('filings.confirm', { target })}</span>
                  <button disabled={busy} className="td-outline" onClick={() => confirm(undefined)}>{t('common.cancel')}</button>
                  <button disabled={busy} className="td-outline" data-testid="filing-confirm-delete"
                    onClick={() => void perform({ action: 'delete', symbol: doc.symbol, documentId: doc.id })}>{t('filings.confirmDelete', { target })}</button>
                </div>}
              </div>;
            })}
          </>}
        </>}
    </div>
  </Dialog>;
}
