import React, { useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, ArrowUp, BookOpen, Check, ChevronLeft, ChevronRight, FileText,
  GitFork, List, LockKeyhole, MessageCircle, Scale, SlidersHorizontal, Sparkles } from 'lucide-react';
import { decisionLabel } from '@finagent/core';
import type { FilingReference, ResearchReport } from '@finagent/core';
import { FilingViewer } from '../filings/FilingViewer';
import type { useChecks } from './NumberReview';
import { useSetAtom } from 'jotai';
import { selectDesktopSymbolAtom } from '../../atoms/workspaceAtoms';
import { openTrackingAtom } from '../../atoms';
import { ExtractMethod } from '../learning/MethodLibrary';
import { RunSlots } from './RunProgress';

const key = (ref: FilingReference) => ref.documentId + '/' + ref.segmentId;
const targets = { receipts: 'pReceipts', settlement: 'pSettlement', revenue: 'pRevenue' };

function Fork({ join }: { join?: boolean }) {
  return <svg aria-hidden="true" className={'tx-fork' + (join ? ' is-join' : '')} viewBox="0 0 840 48" preserveAspectRatio="none">
    <path d="M420 2 C420 28 208 10 208 46" /><path d="M420 2 C420 28 632 10 632 46" />
    <circle cx="420" cy="3" r="3" /><circle cx="208" cy="45" r="3" /><circle cx="632" cy="45" r="3" />
  </svg>;
}

export function ProbeReview({ report, audit, page, select, back, lookup }: {
  report: ResearchReport; audit: ReturnType<typeof useChecks>; page: 'compare' | 'review';
  select: (page: 'compare' | 'review') => void; back: () => void; lookup: () => void;
}) {
  const { t } = useTranslation();
  const { aside } = useContext(RunSlots);
  const [picked, pick] = useState<FilingReference>();
  const [index, setIndex] = useState(0);
  const [question, ask] = useState('');
  const [answer, respond] = useState('');
  const probe = report.retrieval!.probe!;
  const track = useSetAtom(openTrackingAtom);
  const navigate = useSetAtom(selectDesktopSymbolAtom);
  const review = report.probeReview!;
  const plan = report.plan!;
  const compare = page === 'compare';
  const topic = review.before[index];
  const demand = topic === 'demand';
  const withdrawn = review.withdrawn.includes(topic);
  const confirmed = !demand && review.termsConfirmed;
  const blocked = !audit.checks || audit.checks.blocked;
  const claims = audit.checks?.claims.filter(c => c.id.startsWith('pdf-')) ?? [];
  const accepted = probe.branches.flatMap(b => b.accepted);
  const merged = claims.filter(c => accepted.some(r => c.sources[0]?.ref && key(r) === key(c.sources[0].ref)));
  const delta = audit.checks?.claims.find(c => c.id.startsWith('delta-') && c.semantic === 'supported' &&
    c.expected && plan.request.question.includes(c.field));
  const comparison = delta && [delta.field, delta.sources[1]?.period, '→', delta.sources[0]?.period,
    delta.expected + (delta.unit ?? '')].join(' ');
  const steps = report.retrieval?.decisions?.steps ?? [];
  const { branches } = probe;
  const total = plan.request.budget.modelCalls;
  const used = report.usage?.modelCalls ?? 0;
  const charges = steps.filter(s => s.called);
  const budget = [
    ['pFirst', charges.filter(s => s.lane === 'initial').length],
    ...branches.map(b => [b.lane, Number(b.called)] as const),
    ['pOther', used - charges.length], ['pLeft', total - used],
  ] as const;
  const go = (next: 'compare' | 'review', i = 0) => {
    pick(undefined); ask(''); respond(''); setIndex(i); select(next);
  };
  const amount = (c: typeof claims[number]) => [c.sources[0]?.period, c.field, c.sources[0]?.basis === 'ytd' && t('checks.ytd'), c.expected, c.unit].filter(Boolean).join(' ');
  function open(ref: FilingReference) {
    pick(ref);
    if (!aside) requestAnimationFrame(() => document.querySelector<HTMLElement>('.tx-view')?.scrollIntoView());
  }
  function cite(ref: FilingReference, active = false) {
    const claim = claims.find(c => c.sources[0]?.ref && key(c.sources[0].ref) === key(ref));
    const source = claim?.sources[0] ?? claims.find(c => c.sources[0]?.ref?.documentId === ref.documentId)?.sources[0];
    return <button key={key(ref)} disabled={blocked} className="tx-cite" data-accepted={active && !review.discarded} data-testid={active ? 'probe-accepted' : 'probe-cite'}
      onClick={() => open(ref)} aria-pressed={picked && key(picked) === key(ref)}>
      {active && !review.discarded ? <Check size={14} /> : <FileText size={14} />}{source?.period} · p.{ref.segmentId.match(/^p(\d+)/)?.[1] ?? ref.segmentId}
    </button>;
  }
  const labels = review.open.map(gap => t(gap === 'demand' ? 'lookup.pCheckDemand' : 'lookup.pCheckTerms'));
  const usage = budget.map(([label, n]) => (label.length === 1 ? label : t('lookup.' + label)) + ' ' + n);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || blocked) return;
    const text = /预算|次数|花费|费用|budget|cost|call/i.test(q) ? usage.join(' · ') :
      /重复|duplicate/i.test(q) ? branches.map(b => b.lane + ' · ' + t('lookup.pDetails', { count: b.hits.length, n: b.duplicates })).join('\n') :
      /证据|新增|原文|有效|evidence|source|added/i.test(q) ? [t('lookup.pAdd', { count: review.added }), ...merged.map(amount)].join('\n') :
      /缺口|待查|销量|条款|为何|需求|为什么|why|gap|open/i.test(q) ? [t('lookup.pReviewing'), ...labels].join('\n') : '';
    respond(text || t('lookup.pHelp'));
  }
  const panel = picked && !blocked ? <div className="tv-aside tx-view">
    <FilingViewer compact key={key(picked)} {...picked} cutoffMs={plan.cutoffMs} symbol={report.symbol} close={() => pick(undefined)} />
  </div> : <aside className="tx-budget">
    <h2>{compare ? <GitFork size={18} /> : <BookOpen size={18} />}{t(compare ? 'lookup.pRecorded' : 'lookup.pRef')}</h2>
    {compare ? <>
      <section>
        <div className="tx-line"><b>{t('lookup.pSlots')}</b><strong>{used} / {total}</strong></div>
        <div className="tx-meter">{budget.map(([label, n]) => <React.Fragment key={label}>
          {Array.from({ length: n }, (_, i) => <i key={i} data-part={label} />)}
        </React.Fragment>)}</div>
        {budget.map(([label, n]) => <div className="tx-line" key={label}>
          <span><i data-part={label} />{label.length === 1 ? label : t('lookup.' + label)}</span><b>{n}</b>
        </div>)}
        <small>{t('lookup.pFees')}</small>
      </section>
      <section><h3><SlidersHorizontal size={16} />{t('lookup.pRules')}</h3>
        <p>{plan.request.options?.decisionRoute ? decisionLabel(plan.request.options.decisionRoute) : t('lookup.local')}</p><p>{t('lookup.pFair')}</p></section>
      {branches.length > 0 && <section><h3><Scale size={16} />{t('lookup.pFresh')}</h3>
        <p>{t('lookup.pReviewing')}</p><p>{t('lookup.pDistinct')}</p></section>}
    </> : !blocked && claims.map(c => <section key={c.id}>
      <h3>{c.field}</h3><p>{c.expected ? c.expected + ' ' + c.unit : t('lookup.pLead')}</p>
      {c.sources[0]?.ref && cite(c.sources[0].ref)}
    </section>)}
    <form onSubmit={submit}>
      {answer && <p role="status" data-testid="probe-answer">{answer}</p>}
      <label htmlFor="tx-ask">{t('lookup.pInfo')}</label>
      <div><input id="tx-ask" data-testid="probe-ask" disabled={blocked} maxLength={300} value={question}
        placeholder={t('lookup.pAskHint')} onChange={e => { ask(e.target.value); respond(''); }} />
        <button aria-label={t('lookup.pAsk')} disabled={!question.trim() || blocked}><ArrowUp size={18} /></button></div>
    </form>
  </aside>;
  const support = claims.filter(c => c.expected && c.semantic === 'supported' &&
    (delta ? delta.sources.some(s => s.ref && c.sources[0]?.ref && key(s.ref) === key(c.sources[0].ref)) :
      plan.request.question.includes(c.field))).sort((a, b) => a.sources[0].period.localeCompare(b.sources[0].period));
  const summary = report.summary.split('\n\n').at(-1);
  return <article className="td-document tx-probe" data-testid={'probe-' + page}>
    <div className="tx-line">
      <button className="td-link" data-testid="probe-back" onClick={back}><ArrowLeft size={16} />{t('research.returnReport')}</button>
      <button className="td-link" onClick={lookup}>{t('lookup.method')}</button>
      {topic && !blocked && <button className="td-link" data-testid="probe-track" onClick={() => track({
        symbol: report.symbol, reportId: report.id, key: topic })}>{t('tracking.title')}</button>}
      {!!review.before.length && <button className="td-primary" data-testid="probe-switch" onClick={() => go(compare ? 'review' : 'compare')}>
        {t(compare ? 'lookup.pView' : 'lookup.pCompare')}<ArrowRight size={15} /></button>}
    </div>
    <h1>{compare ? plan.request.question : t(demand ? 'lookup.pQDemand' : 'lookup.pQTerms')}</h1>
    <div className="tx-line">
      <span>{report.symbol}　·　{plan.request.cutoff ?? new Date(report.generatedAt).toLocaleDateString()}　·　{plan.request.options?.decisionRoute ? decisionLabel(plan.request.options.decisionRoute) : t('lookup.local')}</span>
      {!compare && <div className="tx-switch">
        {t('lookup.pSwitch', { n: index + 1, count: review.before.length })}
        <button disabled={!index} aria-label={t('lookup.pPrevious')} onClick={() => go('review', index - 1)}><ChevronLeft size={17} /></button>
        <button disabled={index + 1 >= review.before.length} data-testid="probe-next"
          aria-label={t('lookup.pNext')} onClick={() => go('review', index + 1)}><ChevronRight size={17} /></button>
      </div>}
    </div>
    {blocked ? <section className="tx-summary">
      <h2>{t('checks.blocked')}</h2><button className="td-link" onClick={audit.reload}>{t('common.retry')}</button>
    </section> : compare ? <>
      <section className="tx-base">
        <h2><List size={18} />{t('lookup.pInitial')}<em>{t(probe.before.open.length ? 'lookup.pOpen' : 'lookup.pNoAction')}</em></h2>
        <p>{comparison && <strong>{comparison}　</strong>}{probe.stop === 'compared' ? t('lookup.pIntro', { count: probe.before.evidence.length })
          : t('lookup.' + ({ budget: 'pBudget', unavailable: 'pUnavailable', noGap: 'pNoGap' })[probe.stop])}</p>
      </section>
      {branches.length > 0 && <>
        <Fork />
        <div className="tx-pair">{branches.map(b => <section key={b.lane} className="tx-branch" data-testid={'probe-' + b.lane}>
          <h2><b>{b.lane}</b>{t('lookup.' + targets[b.target])}
            <small>{t(b.lane === 'A' ? 'lookup.pGeneral' : 'lookup.pDomain')}</small></h2>
          <p>{t('lookup.' + targets[b.target] + 'Hint')}</p>
          <div className="tx-stats">
            <div className="tx-line"><span>{t('lookup.pDetails', { count: b.hits.length, n: b.duplicates })}</span>
              <span>{t('lookup.pCall', { count: Number(b.called) })} · {b.state === 'interrupted' ? '—' : b.elapsedMs + ' ms'}</span></div>
            {b.state !== 'judged' ? <p>{t('lookup.' + b.state)}</p> : review.discarded ? <p>{t('lookup.pGone')}</p> :
              b.accepted.length ? merged.filter(c => b.accepted.some(r => c.sources[0]?.ref && key(r) === key(c.sources[0].ref)))
                .map(c => <strong key={c.id}>{amount(c)}</strong>) : <p>{t('lookup.pNone')}</p>}
          </div>
          <div className="tx-refs">{b.hits.map(r => cite(r, b.accepted.some(v => key(v) === key(r))))}</div>
          <footer>{review.discarded || !b.accepted.length ? <><List size={16} />{t(review.discarded ? 'lookup.pGone' : 'lookup.pNoMerge')}</> :
            <><Check size={16} />{t('lookup.pAdd', { count: b.accepted.length })}</>}</footer>
        </section>)}</div>
        <Fork join />
      </>}
    </> : <div className="tx-review">
      <div className="tx-line"><b>{t('lookup.pReview')}</b><span><LockKeyhole size={15} />{t('lookup.pIndependent')}</span></div>
      <div className="tx-pair">
        <section className="tx-branch"><h2><BookOpen size={19} />{t('lookup.pSupport')}</h2>
          {comparison && <p><strong>{comparison}</strong></p>}
          {support.length ? support.slice(0, 2).map(c => <p key={c.id}>{amount(c)}</p>) : <p>{t('lookup.pAbsent')}</p>}
          <div className="tx-refs">{support.slice(0, 2).map(c => c.sources[0]?.ref && cite(c.sources[0].ref))}</div>
        </section>
        <section className="tx-branch"><h2><Scale size={19} />{t('lookup.pDoubt')}</h2>
          <p>{confirmed ? t('lookup.pLiteral') : t('lookup.pReviewing')}</p>
          <p>{demand && merged.length ? merged.map(amount).join(' · ') : t('lookup.pDistinct')}</p>
          <div className="tx-refs">{!demand && probe.before.confirmedTerms ? cite(probe.before.confirmedTerms) :
            branches[demand ? 0 : 1]?.hits.map(r => cite(r, merged.some(c => c.sources[0]?.ref && key(c.sources[0].ref) === key(r))))}</div>
        </section>
      </div>
      <section className="tx-base"><h2><GitFork size={18} />{t('lookup.pAlternatives')}
        <button className="td-link" onClick={() => {
          const input = document.getElementById('tx-ask'); input?.scrollIntoView({ block: 'nearest' }); input?.focus();
        }}><MessageCircle size={15} />{t('lookup.pAsk')}</button></h2>
        <p>{t(withdrawn ? 'lookup.pRemoved' : confirmed ? 'lookup.pLiteral' : demand ? 'lookup.pADemand' : 'lookup.pATerms')}</p>
      </section>
    </div>}
    {!blocked && <section className="tx-summary" data-testid="probe-verdict">
      <h2><Sparkles size={19} />{t(compare ? review.added ? 'lookup.pAfter' : 'lookup.pFirstOnly' : 'lookup.pVerdict')}
        <em>{t('lookup.pKept')}</em>
        <button className="td-link" onClick={back}>{t('lookup.pOpenReport')}<ArrowRight size={15} /></button>
      </h2>
      {!compare && <p><strong>{t(withdrawn ? 'lookup.pRemoved' : confirmed ? 'lookup.pLiteral' : 'lookup.pNoProof')}</strong>
        {' '}<span className={confirmed ? '' : 'tx-unproven'}>{t(demand ? 'lookup.pDemand' : 'lookup.pTerms')}</span></p>}
      <p>{summary}</p>
      {!!labels.length && <p className="tx-open">{t('lookup.pRecheck')}　{labels.join(' · ')}</p>}
      <div className="tx-line">
        {topic && <ExtractMethod reportId={report.id} compare={compare}/>}
        {compare && <button className="td-link" data-testid="probe-graph"
          onClick={() => navigate(report.symbol, 'graph', report.id)}><GitFork size={15}/>{t('navigation.graph')}</button>}
        {(compare ? review.added > 0 : !withdrawn && !confirmed) && <>
        <button className="td-link" disabled={audit.busy} data-testid="probe-revise"
          onClick={() => void audit.run(compare ? { action: 'discard', reportId: report.id }
            : { action: 'withdraw', reportId: report.id, topic })}>{t(compare ? 'lookup.pDiscard' : 'lookup.pWithdraw')}</button>
        <small>{t('lookup.pAction')}</small></>}
      </div>
    </section>}
    {aside ? createPortal(panel, aside) : panel}
  </article>;
}
