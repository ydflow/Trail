import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpenText, Check, ChevronLeft, ChevronRight, FileText, Maximize2, PencilLine, Plus, Search, X,
} from 'lucide-react';
import type { FilingBounds, FilingDocument, FilingReference, FilingResponse, FilingScope, FilingSegment } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { Dialog } from '../primitives/Dialog';
import { issue, issueKey, referencedSegment, referenceLimit, rowHeading, sameReference, send } from './filings';
import { PdfPage } from './PdfPage';

interface Props extends FilingScope {
  documentId: string;
  segmentId?: string;
  inspect?: boolean;
  compact?: boolean;
  close: () => void;
  editing?: { refs: FilingReference[]; toggle?: (ref: FilingReference) => void };
}

export function FilingTitle({ doc }: { doc: FilingDocument }) {
  const { t } = useTranslation();
  return <div className="tf-title">
    <FileText size={19} />
    <div>
      <strong>{doc.name}</strong>{doc.previousId && <small className="tf-badge">{t('filings.revision')}</small>}
      <p>{doc.symbol}{doc.period && ' · ' + t('filings.periodEnd', { period: doc.period })}
        <span>{t('filings.publishedAt', { date: doc.published.replace('T', ' ') })}</span></p>
    </div>
  </div>;
}

export function Location({ segment }: { segment: FilingSegment }) {
  const { t } = useTranslation();
  return <>{t('filings.page', { page: segment.page })}
    {segment.printedPage != null && ' · ' + t('filings.printed', { page: segment.printedPage })}
    {' · '}{segment.kind === 'cell' ? t('filings.cell', {
      table: segment.table, row: segment.row, column: segment.column,
    }) : t('filings.paragraph', { index: segment.paragraph })}
    {segment.unit && ' · ' + t('filings.unitLabel', { unit: segment.unit })}
    {segment.manual && ' · ' + t('filings.manual')}</>;
}

function Correction({ bounds, select, pending, save, cancel }: {
  bounds?: FilingBounds;
  select: (value?: FilingBounds) => void;
  pending: boolean;
  save: (text: string, printed?: number, unit?: string) => void;
  cancel: () => void;
}) {
  const { t } = useTranslation();
  const [text, change] = useState('');
  const [unit, setUnit] = useState('');
  const [printed, setPrinted] = useState('');
  const valid = bounds && bounds.width > 0 && bounds.height > 0 && bounds.x + bounds.width <= 1 && bounds.y + bounds.height <= 1;
  return <form className="tf-correction" onSubmit={event => {
    event.preventDefault();
    if (valid && text.trim() && !pending) save(text.trim(), printed ? Number(printed) : undefined, unit.trim() || undefined);
  }}>
    <p>{t('filings.drawHelp')}</p>
    <div className="tf-fields">
      {(['x', 'y', 'width', 'height'] as const).map(field => <label key={field}>{t('filings.' + field)} %
        <input data-testid={'filing-' + field} type="number" min={0} max={100} step="any" required
          value={bounds ? Number((bounds[field] * 100).toFixed(4)) : ''}
          onChange={event => select({ x: 0, y: 0, width: 0, height: 0, ...bounds, [field]: Number(event.target.value) / 100 })} />
      </label>)}
    </div>
    <label>{t('filings.transcription')}
      <textarea data-testid="filing-text" rows={3} required maxLength={4000} value={text} onChange={e => change(e.target.value)} />
    </label>
    <div className="tf-fields">
      <label>{t('filings.printedPage')}<input data-testid="filing-printed" type="number" min={1} max={99999}
        value={printed} onChange={e => setPrinted(e.target.value)} /></label>
      <label>{t('filings.unit')}<input data-testid="filing-unit" maxLength={32}
        value={unit} onChange={e => setUnit(e.target.value)} /></label>
    </div>
    <div className="td-actions">
      <button className="td-outline" type="button" disabled={pending} onClick={cancel}>{t('common.cancel')}</button>
      <button type="submit" data-testid="filing-save" className="td-primary" disabled={pending || !valid || !text.trim()}>
        {t('filings.save')}
      </button>
    </div>
  </form>;
}

export function FilingViewer({ documentId, segmentId, symbol, cutoffMs, editing, inspect, compact, close }: Props) {
  const { t } = useTranslation();
  const { filings } = useFinagentClient();
  const [page, setPage] = useState<number>();
  const [reply, update] = useState<FilingResponse>();
  const [picked, pick] = useState(segmentId);
  const [search, setSearch] = useState('');
  const [failure, fail] = useState('');
  const [pending, wait] = useState(false);
  const [edit, correct] = useState(false);
  const [bounds, select] = useState<FilingBounds>();
  const [expanded, zoom] = useState(false);
  const [attempt, retry] = useState(0);
  const [number, setNumber] = useState('');
  const viewer = useRef<HTMLElement>(null);
  const doc = reply?.document;
  const actual = reply?.page;
  const physical = reply?.pages?.find(item => item.page === actual);
  const query = search.trim().toLowerCase();
  const visible = reply?.segments?.filter(segment => segment.text.toLowerCase().includes(query)) ?? [];
  // A hidden selection cannot be cited or highlighted. Clearing the filter restores it.
  const selected = visible.find(segment => segment.id === picked);
  const heading = selected && rowHeading(selected, reply?.segments);
  const target = selected && { documentId, segmentId: selected.id };
  const included = target && editing?.refs.some(item => sameReference(item, target));
  const full = !included && editing && editing.refs.length >= referenceLimit;
  const scope = { symbol, ...(cutoffMs != null && { cutoffMs }) };
  // First open resolves the immutable ID through the main process. Each page
  // change re-checks the same scope. Bytes live only while this view is open.
  const needsBytes = !reply?.bytes;
  useEffect(() => {
    if (!filings) return;
    let disposed = false;
    wait(true);
    fail('');
    void send(filings, {
      action: 'open', documentId, symbol, ...(cutoffMs != null && { cutoffMs }),
      ...(page ? { page } : segmentId ? { segmentId } : {}), ...(needsBytes && { includeBytes: true }),
    }).then(next => {
      if (disposed) return;
      if (next.document?.id !== documentId || next.document.symbol !== symbol || !next.page ||
          (!page && segmentId && !referencedSegment(next, { documentId, segmentId }, symbol)) ||
          (needsBytes && !next.bytes?.length)) {
        update(undefined);
        fail('filings.unavailable');
        return;
      }
      update(previous => ({ ...next, bytes: next.bytes ?? previous?.bytes }));
      setNumber(String(next.page));
      pick(next.segments?.find(item => item.id === segmentId)?.id ?? (editing ? next.segments?.[0]?.id : undefined));
      setSearch('');
    }).catch(error => {
      if (!disposed) { update(undefined); fail(issue(error)); }
    }).finally(() => { if (!disposed) wait(false); });
    return () => { disposed = true; };
    // Bytes/selection are results of this request, not triggers for another open.
  }, [filings, symbol, documentId, cutoffMs, segmentId, page, attempt]);

  async function save(text: string, printedPage?: number, unit?: string) {
    if (!filings || !bounds || !actual || pending) return;
    wait(true);
    fail('');
    try {
      const result = await send(filings, { action: 'correct', ...scope, documentId, page: actual, bounds, text,
        ...(unit && { unit }), ...(printedPage && { printedPage }) });
      const ids = new Set(reply?.segments?.map(segment => segment.id));
      const added = result.segments?.find(item => item.manual && !ids.has(item.id));
      if (!added || result.page !== actual) { fail('filings.unavailable'); return; }
      update({ ...reply, ...result, bytes: reply?.bytes });
      pick(added.id);
      setSearch('');
      correct(false);
      select(undefined);
    } catch (error) { fail(issue(error)); }
    finally { wait(false); }
  }

  const paper = actual && reply?.bytes && <PdfPage bytes={reply.bytes} page={actual}
    bounds={edit ? bounds : selected?.bounds} onSelect={edit ? select : undefined} />;
  const pager = doc && actual && <form className="tf-pager" onSubmit={event => {
    event.preventDefault();
    const value = Number(number);
    if (Number.isInteger(value) && value >= 1 && value <= doc.pageCount && !edit && !pending) setPage(value);
  }}>
    <button type="button" className="td-icon" disabled={pending || edit || actual <= 1} data-testid="filing-prev"
      aria-label={t('filings.prev')} onClick={() => setPage(actual - 1)}><ChevronLeft size={16} /></button>
    <input type="number" aria-label={t('filings.physicalPage')} min={1} max={doc.pageCount} required value={number}
      data-testid="filing-page" disabled={pending || edit} onChange={event => setNumber(event.target.value)} />
    <span>/ {doc.pageCount}</span>
    <button type="button" className="td-icon" disabled={pending || edit || actual >= doc.pageCount} data-testid="filing-next"
      aria-label={t('filings.next')} onClick={() => setPage(actual + 1)}><ChevronRight size={16} /></button>
    {segmentId && selected?.id !== segmentId && <button type="button" className="td-link" disabled={pending}
      onClick={() => {
        if (page !== undefined) setPage(undefined);
        else { setSearch(''); pick(segmentId); }
      }}>{t('filings.return')}</button>}
    <button type="button" className="td-link" data-testid="filing-zoom" disabled={edit || pending}
      onClick={() => zoom(true)}><Maximize2 size={15} />{t('filings.expand')}</button>
  </form>;

  return <section ref={viewer} className={'tf-viewer' + (editing ? ' tf-editor' : ' td-evidence')} data-testid="filing-viewer"
    onKeyDown={event => { if (!editing && !expanded && event.key === 'Escape' && !event.defaultPrevented) close(); }}
    tabIndex={-1} data-document-id={documentId} data-segment-id={selected?.id} aria-busy={pending}>
    {!editing && <header className="td-row">
      <h2><BookOpenText size={18} />{t('filings.locate')}</h2>
      <button className="td-icon" data-testid="filing-viewer-close" onClick={close} aria-label={t('common.close')}><X size={17} /></button>
    </header>}
    {(!filings || failure) && <div className="tf-error" role="alert" data-testid="filing-unavailable">
      {t(failure || 'filings.unavailable', t('filings.unavailable'))}
      {filings && !edit && <button className="td-link" onClick={() => retry(n => n + 1)}>{t('filings.retry')}</button>}
    </div>}
    {pending && !doc && <p role="status">{t('filings.loading')}</p>}
    {doc && <div className="tf-preview">
      <FilingTitle doc={doc} />
      {paper}
      {pager}
      {expanded && <Dialog open title={t('filings.page', { page: actual })} className="tf-expanded" onClose={() => zoom(false)}>
        {paper}
      </Dialog>}
      {selected && !edit && <div className="tf-quote" data-testid="filing-location">
        <b><Location segment={selected} /></b>
        {heading && <strong>{heading}</strong>}
        <p>{selected.text}</p>
      </div>}
      {!editing && !compact && <p className="tf-hint">{t('filings.boundary')}</p>}
      <details className="tf-integrity"><summary>{t('filings.source')}</summary>
        <p>{t('filings.' + doc.source)} · {t('filings.localOnly')}</p>
        <code>SHA-256 · {doc.hash}</code></details>
    </div>}
    {doc && (editing || inspect) && <div className="tf-index">
      {doc.warnings.map(code => <p className="tf-warning" key={code}>{t(issueKey(code), t('filings.review'))}</p>)}
      {physical?.status !== 'text' && physical && <p className="tf-warning">{t('filings.' + physical.status)}</p>}
      {edit ? <Correction bounds={bounds} select={select} pending={pending}
        save={save} cancel={() => { correct(false); select(undefined); fail(''); }} />
        : <>
          <div className="td-row">
            <b>{t('filings.onPage')}</b>
            {editing && <button className="td-link" data-testid="filing-correct" disabled={pending}
              onClick={() => correct(true)}><PencilLine size={15} />{t('filings.correct')}</button>}
          </div>
          <label className="tf-search"><Search size={16} />
            <input data-testid="filing-search" type="search" value={search} placeholder={t('filings.search')}
              aria-label={t('filings.search')} onChange={event => setSearch(event.target.value)}
              data-escape-clears={!editing && search ? true : undefined}
              onKeyDown={event => {
                if (editing || event.key !== 'Escape') return;
                // Escape during IME composition belongs to the candidate window.
                const composing = event.nativeEvent.isComposing;
                if (!composing && !search) return;
                event.stopPropagation();
                if (composing) return;
                event.preventDefault();
                setSearch('');
              }} />
          </label>
          <div className="tf-segments">
            {visible.map(segment => <button key={segment.id} data-testid="filing-segment" data-kind={segment.kind}
              data-segment-id={segment.id} data-manual={!!segment.manual} aria-pressed={picked === segment.id}
              disabled={pending} onClick={() => {
                pick(segment.id);
                if (inspect && viewer.current) {
                  viewer.current.focus({ preventScroll: true });
                  viewer.current.scrollTop = 0;
                }
              }}>
              <small><Location segment={segment} /></small><span>{segment.text}</span>
            </button>)}
            {!visible.length && <p className="tf-hint">{t(query ? 'filings.noMatch' : 'filings.review')}</p>}
          </div>
          {editing && (!editing.toggle || full) && <p className="tf-warning">{t(full ? 'filings.limit' : 'filings.scope')}</p>}
          {target && editing && <div className="td-row tf-add">
            <span>{t('filings.chosen', { count: editing.refs.length })}</span>
            <button className={included ? 'td-outline' : 'td-primary'} data-testid="filing-toggle"
              aria-pressed={!!included} disabled={!editing.toggle || !!full || pending}
              onClick={() => editing.toggle?.(target)}>
              {included ? <Check size={16} /> : <Plus size={16} />}{t(included ? 'filings.remove' : 'filings.add')}
            </button>
          </div>}
        </>}
    </div>}
  </section>;
}
