import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, FileText, X } from 'lucide-react';
import type { FilingReference, FilingScope, FilingSegment, ResearchReport } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { FilingViewer, Location } from './FilingViewer';
import { referencedSegment, rowHeading, send } from './filings';

interface Props extends FilingScope {
  refs: FilingReference[];
  context: 'entry' | 'plan' | 'report';
  remove?: (ref: FilingReference) => void;
  open?: (index: number) => void;
  selected?: number;
}

export function FilingReferences(props: Props) {
  return <div className={'tf-refs tf-' + props.context + '-refs'} data-testid={props.context + '-filing-refs'}>
    {props.refs.map(({ documentId, segmentId }, index) => <ReferenceRow {...props} index={index}
      key={JSON.stringify([props.symbol, props.cutoffMs, documentId, segmentId])} />)}
  </div>;
}

function ReferenceRow({ refs, index, selected, context, remove, open, symbol, cutoffMs }: Props & { index: number }) {
  const { t } = useTranslation();
  const { filings } = useFinagentClient();
  const { documentId, segmentId } = refs[index];
  const [location, resolve] = useState<{ name: string; segment: FilingSegment; heading?: string } | null>();
  useEffect(() => {
    if (!filings) { resolve(null); return; }
    let disposed = false;
    void send(filings, { action: 'open', symbol, documentId, segmentId, ...(cutoffMs != null && { cutoffMs }) })
      .then(reply => {
        const segment = referencedSegment(reply, { documentId, segmentId }, symbol);
        if (!disposed) resolve(segment && reply.document ? {
          name: reply.document.name, segment, heading: rowHeading(segment, reply.segments),
        } : null);
      }).catch(() => { if (!disposed) resolve(null); });
    return () => { disposed = true; };
  }, [filings, symbol, cutoffMs, documentId, segmentId]);

  const identity = {
    'data-testid': context + '-filing-ref', 'data-document-id': documentId, 'data-segment-id': segmentId,
  };
  const label = location ? <span className="tf-label">
    <b>{location.name}</b><small><Location segment={location.segment} /></small>
    {context === 'report' && <span>{location.heading && location.heading + ' · '}{location.segment.text}</span>}
  </span> : location === null ? <span data-testid="filing-unavailable">{t('filings.unavailable')}</span>
    : <span>{t('filings.loading')}</span>;
  return open ? <button {...identity} type="button" className="tf-ref" aria-pressed={selected === index}
    disabled={!location} onClick={() => open(index)}>
    <span className="tf-number">{index + 1}</span>{label}<ArrowUpRight size={16} />
  </button> : <div {...identity} className="tf-ref">
    <FileText size={16} />{label}
    {remove && <button type="button" className="td-icon" aria-label={t('filings.remove')} data-testid="entry-filing-remove"
      onClick={() => remove({ documentId, segmentId })}><X size={15} /></button>}
  </div>;
}

export function FilingPanel({ report, index, close }: { report: ResearchReport; index: number; close: () => void }) {
  const ref = report.plan?.request.filingRefs?.[index];
  if (!ref || report.plan?.request.symbol !== report.symbol) return null;
  return <FilingViewer key={JSON.stringify([report.id, ref.documentId, ref.segmentId])}
    {...ref} symbol={report.symbol} cutoffMs={report.plan.cutoffMs} close={close} />;
}
