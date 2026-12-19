import React, { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, ArrowRightLeft, Calculator, CheckCircle2, Database, LockKeyhole, RotateCw, X } from 'lucide-react';
import type { CheckCommand, CheckedClaim, CheckSource, ReportChecks, ResearchReport } from '@finagent/core';
import { desktopPageAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import { FilingViewer } from '../filings/FilingViewer';
import { returnForEvidence } from '../layout/desktop/NewResearch';
import { RunSlots } from './RunProgress';
import { StatementTrend } from './StatementTrend';

// The docked citation panel is a sibling of the document. Share its verified
// snapshot for this mount only, without reopening the checkpoint or local PDFs.
const openChecks = atom<ReportChecks | undefined>(undefined);

export function useReportChecks(report: ResearchReport) {
  const checks = useAtomValue(openChecks);
  return report.verification && checks?.reportId === report.id ? checks : undefined;
}

export function useChecks(report: ResearchReport, onRevision: (id: string) => void) {
  const { research } = useFinagentClient();
  const checks = useReportChecks(report);
  const update = useSetAtom(openChecks);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const seq = useRef(0);
  async function run(command: CheckCommand) {
    const current = ++seq.current;
    wait(true);
    fail(false);
    try {
      const reply = await research?.checkReport?.(command);
      if (current !== seq.current) return;
      if (!reply?.ok) throw new Error();
      if (command.action !== 'read') onRevision(reply.data.reportId);
      else if (reply.data.reportId === report.id) update(reply.data);
    } catch {
      if (current === seq.current) { update(undefined); fail(true); }
    } finally { if (current === seq.current) wait(false); }
  }
  const reload = () => void run({ action: 'read', reportId: report.id });
  useEffect(() => {
    if (!report.verification) return;
    reload();
    return () => { seq.current++; update(undefined); };
  }, [report.id, research, update]);
  return { checks, reload, busy, error, run };
}
type Props = { report: ResearchReport; audit: ReturnType<typeof useChecks>; selected?: string;
  select: (id: string) => void };

type Translate = ReturnType<typeof useTranslation>['t'];

// Each endpoint of a daily series has its own time. Neither the last bar
// nor the retrieval date can stand in for a missing endpoint.
export function spotTime(source: CheckSource) {
  const time = Date.parse(source.period);
  return time > 0 && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(source.period) ? time : undefined;
}

function basis(source: CheckSource | undefined, t: Translate) {
  if (source?.basis && source.field !== 'statements') return t('checks.' + source.basis);
}

export function isStatementSource(source: CheckSource) {
  return !source.ref && source.provider === 'tushare' && (source.basis === 'ytd' || source.basis === 'balance');
}

// Group the integer digits without rounding a stored decimal through Number.
function rawAmount(source: CheckSource) {
  return source.value?.replace(/^-?\d+/, digits => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
}

// A financial statement has two calendar dates, neither is an exchange timestamp.
export function StatementSnapshot({ source }: { source: CheckSource }) {
  const { t } = useTranslation();
  return <div className="py-2">
    <div className="td-row flex-wrap">
      <span>{t('security.tushare.metrics.' + source.field)}</span>
      <strong>{rawAmount(source)} {source.unit}</strong>
    </div>
    <small className="block">
      {t('security.tushare.periodEnd')} {source.period} · {basis(source, t)}
    </small>
    <small className="block">{t('security.tushare.disclosed')} {source.published || t('research.noTime')}</small>
  </div>;
}

function fieldLabel(field: string, source: CheckSource | undefined, report: ResearchReport, t: Translate) {
  if (source && isStatementSource(source)) return t('security.tushare.metrics.' + field) + ' · ' + source.period;
  const daily = source?.provider === 'tushare';
  const title = t('checks.' + (daily && field === 'lastPrice' ? 'close' : field));
  if (source?.basis !== 'spot') return title;
  const time = spotTime(source);
  const timeZone = daily ? 'Asia/Shanghai' : report.plan?.request.timeZone ?? 'UTC';
  const date = time ? new Date(time).toLocaleDateString('sv-SE', { timeZone }) : t('research.noTime');
  return title + ' · ' + date;
}

function label(c: CheckedClaim, report: ResearchReport, t: Translate) {
  if (c.id.startsWith('section-') && c.section != null) return report.sections[c.section].title;
  return c.sources[0]?.ref || c.field === 'PDF' ? c.field : fieldLabel(c.field, c.sources[0], report, t);
}

type EvidenceProps = { check: CheckedClaim; report: ResearchReport; close: () => void };

function Evidence({ check, report, close, panel }: EvidenceProps & { panel: React.Ref<HTMLDivElement> }) {
  const { t } = useTranslation();
  const [index, pick] = useState(0);
  const [question, ask] = useState('');
  const [answer, respond] = useState('');
  const source = check.sources[index];
  const heading = label(check, report, t);
  const formula = check.formula;
  const comparison = check.id.startsWith('yoy-') && check.sources.length === 2;
  const explain = () => {
    const q = question.trim();
    if (!q) return;
    const origin = check.sources.map(s => [s.field, s.period, s.page && 'p.' + s.page, s.runId].filter(Boolean).join(' · ')).join('\n');
    const result = /为何|原因|导致|需求|说明|证明|归因|why|cause/i.test(q) ? t('checks.noCause') :
      /来源|哪里|原文|页|时点|版本|source|page/i.test(q) ? origin :
      /单位|口径|财期|时期|period|unit/i.test(q) ? check.sources.map(s => [s.period, s.currency, s.unit,
        basis(s, t)].filter(Boolean).join(' · ')).join('\n') :
      /计算|公式|复算|分母|怎么算|核验|formula|calculate/i.test(q) ? formula : '';
    respond(result || t('checks.noAnswer'));
  };
  return <div className="tv-aside" data-testid="check-aside" ref={panel} tabIndex={-1}
    onKeyDown={event => {
      if (!source?.ref && event.key === 'Escape' && !event.nativeEvent.isComposing) {
        event.stopPropagation();
        close();
      }
    }}>
    {source?.ref ? <>
      {check.sources.length > 1 && <div className="tv-periods">{check.sources.map((s, i) =>
        <button key={i} className="td-link" aria-pressed={index === i}
          onClick={() => pick(i)}>{s.period}</button>)}</div>}
      <FilingViewer key={index} compact {...source.ref} symbol={report.symbol} cutoffMs={report.plan?.cutoffMs} close={close} />
    </> : <>
      <header className="td-row"><h2><Calculator size={19} />{t('checks.independent')}</h2>
        <button className="td-icon" aria-label={t('common.close')} onClick={close}><X size={16} /></button></header>
      {comparison ? <section className="tv-original tv-yoy" data-testid="trend-source">
        <h3><Database size={17} />{t('security.tushare.metrics.' + check.field)}</h3>
        <small>{t('security.tushare.compareYears')} · {basis(source, t)} · Tushare</small>
        {check.sources.map(s => <div key={s.period}>
          <div className="td-row"><time>{s.period}</time>
            <strong>{rawAmount(s)} {s.unit}</strong>
          </div>
          <small>{t('security.tushare.disclosed')} {s.published}</small>
        </div>)}
      </section> : <section className="tv-original">
        <h3><Database size={19} />{t('checks.snapshot')}</h3>
        {check.sources.map((s, i) => isStatementSource(s) ? <StatementSnapshot key={i} source={s} /> : <div className="td-row" key={i}>
          <span>{s.value != null ? fieldLabel(s.field, s, report, t) : heading}</span>
          <strong>{s.value} {s.unit ?? s.provider}</strong>
        </div>)}
        {!source && t('checks.missing')}
      </section>}
    </>}
    {comparison && formula ? <section className="tv-formula tv-yoy">
      <h3><Calculator size={17} />{t('security.tushare.yoy')}<strong>{check.expected}%</strong></h3>
      <p data-testid="check-formula">{formula}</p>
    </section> : formula && <section className="tv-formula">
      <h3><Calculator size={16} />{heading} · {t('checks.calculation')}</h3>
      <p data-testid="check-formula">{formula}</p>
      {check.denominator && <small>{t('checks.denominator')} · {check.denominator}</small>}
      <b className={check.status === 'supported' ? 'tv-good' : 'tv-bad'}>{t(check.status === 'supported' ? 'checks.match' : 'checks.mismatch')}</b>
    </section>}
    <details><summary>{t('checks.lineage')}</summary>
      <p>{report.id}</p>
      {check.sources.map((s, i) => <article key={i}>
        {s.symbol} · {s.field} · {s.period} {basis(s, t)}
        <p>{s.published} {s.provider} {s.currency} {s.unit} {s.runId}</p>
        <code>{s.version}</code>
      </article>)}
    </details>
    <div className="tv-ask">
      <b>{t('checks.ask')} · {heading}</b>
      <p>{answer || t('checks.local')}</p>
      <form onSubmit={e => { e.preventDefault(); explain(); }}>
        <input value={question} maxLength={300} data-testid="check-question" onChange={e => ask(e.target.value)}
          placeholder={t('checks.question')} aria-label={t('checks.ask')} />
        <button className="td-link" disabled={!question.trim()} aria-label={t('checks.ask')}><ArrowRight size={18} /></button>
      </form>
    </div>
  </div>;
}

function Aside(props: EvidenceProps) {
  const { aside } = useContext(RunSlots);
  // The desktop sidebar mounts after the first inline render. Keep the
  // opener above the portal boundary so moving the panel doesn't lose focus.
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const filing = !!props.check.sources[0]?.ref;
  React.useLayoutEffect(() => {
    const button = document.activeElement;
    if (button instanceof HTMLElement &&
        button.matches('[data-testid="check-row"], [data-testid="check-show-source"], [data-testid="trend-point"]')) opener.current = button;
    if (!filing && opener.current?.isConnected && (button === opener.current || button === document.body)) {
      // The inline panel may be replaced by a portal in the same frame. Focusing
      // that temporary node must not scroll the chart out of the reading pane.
      panel.current?.focus({ preventScroll: true });
      if (!aside) {
        const node = panel.current;
        const frame = window.requestAnimationFrame(() => {
          if (node?.isConnected && node === document.activeElement) node.scrollIntoView({ block: 'start' });
        });
        return () => window.cancelAnimationFrame(frame);
      }
    }
  }, [aside, filing, props.check.id]);
  const content = <Evidence {...props} key={props.check.id} panel={panel} close={() => {
    props.close();
    if (!filing) opener.current?.focus();
  }} />;
  return aside ? createPortal(content, aside) : <div className="td-inline-evidence">{content}</div>;
}

function ClaimRow({ check, report, select, selected }: Pick<Props, 'report' | 'select' | 'selected'> & { check: CheckedClaim }) {
  const { t } = useTranslation();
  const source = check.sources[0];
  const qualifier = source?.basis !== 'spot' && basis(source, t);
  return <button className="tv-row" aria-pressed={selected === check.id} data-testid="check-row"
    data-id={check.id} data-status={check.status} onClick={() => select(check.id)}>
    <b>{t('checks.' + check.semantic)}</b>
    <span>{label(check, report, t)}{qualifier && ' · ' + qualifier}
      {source?.ref && ' · ' + check.sources.map(s => s.period).reverse().join(' → ')}
      {check.draft && <strong>　{check.draft} {check.unit}</strong>}
      {check.reason && ' · ' + t('checks.' + check.reason)}</span>
    <small>{check.cited ? t('checks.cited') : t('checks.notCited')} {source?.page && 'p.' + source.page}</small>
  </button>;
}

/** Compare changes over the same two disclosed dates. Never interpolate intervening periods. */
function FactChart({ rows, select, selected }: { rows: CheckedClaim[]; select: Props['select']; selected?: string }) {
  const { t } = useTranslation();
  const first = rows.find(c => c.id === selected) ?? rows[0];
  if (!first) return null;
  const [end, start] = first.sources;
  const pair = [first, ...rows.filter(c => c !== first && c.sources[0].period === end.period &&
    c.sources[1].period === start.period)].slice(0, 2).sort((a, b) => a.field.localeCompare(b.field, 'zh-CN'));
  const values = [0, ...pair.map(c => Number(c.expected))];
  const step = Math.max(1, Math.ceil((Math.max(...values) - Math.min(...values)) / 4));
  const top = Math.ceil(Math.max(...values) / step) * step;
  const y = (v: number) => 18 + (top - v) / step * 30;
  return <section className="tv-chart">
    <div className="td-row"><h2>{t('checks.comparison')}</h2>
      {pair.map((c, i) => <button key={c.id} onClick={() => select(c.id)} data-series={i}>{c.field}</button>)}</div>
    <svg viewBox="0 0 780 210" role="img" aria-label={pair.map(c => c.field + ' ' + c.expected + '%').join(', ')}>
      {Array.from({ length: 6 }, (_, i) => <g key={i} transform={'translate(0 ' + (18 + i * 30) + ')'}>
        <text x="52" y="4" textAnchor="end">{top - i * step}%</text>
        <line x1="65" x2="770" stroke="var(--border-strong)" strokeDasharray={top === i * step ? '' : '4 5'} /></g>)}
      {pair.map((c, i) => {
        const endY = y(Number(c.expected));
        const near = pair.length > 1 && Math.abs(endY - y(Number(pair[1 - i].expected))) < 20;
        return <g key={c.id} data-series={i}>
          <path d={'M90 ' + y(0) + ' L655 ' + endY} stroke="currentColor" strokeWidth="3" />
          <circle cx="90" cy={y(0)} r="4" fill="var(--surface)" stroke="currentColor" strokeWidth="2" />
          <circle cx="655" cy={endY} r="5" fill="currentColor" />
          <text x="673" y={endY + 5 + (near ? i ? 10 : -10 : 0)} className="tv-last">{c.expected}%</text>
        </g>;
      })}
      <text x="90" y="198" textAnchor="middle">{start.period}</text>
      <text x="655" y="198" textAnchor="middle">{end.period}</text>
    </svg>
  </section>;
}

export function CheckSummary({ report, audit, selected, select, close }: Props & { close: () => void }) {
  const { t } = useTranslation();
  const checks = audit.checks;
  if (!checks) return audit.error ? <button className="td-link" onClick={audit.reload}>{t('checks.retry')}</button>
    : <p role="status">{t('filings.loading')}</p>;
  const trend = checks.blocked ? undefined : checks.trend;
  const current = checks.claims.find(c => c.id === selected) ?? trend?.points.find(c => c.id === selected);
  const visible = checks.claims.filter(c => c.expected || c.reason === 'version');
  if (trend) visible.sort((a, b) => Number(!!b.inSummary) - Number(!!a.inSummary));
  return <>
    {checks.blocked && <p className="tv-bad" role="alert">{t('checks.locked')}</p>}
    {trend && <StatementTrend key={report.id} {...{ trend, selected, select, close }} />}
    <FactChart rows={visible.filter(c => c.id.startsWith('delta-') && c.status === 'supported')} {...{ select, selected }} />
    {!!visible.length && <section className="tv-list">
      <h2>{t('checks.facts')} <span>{t('checks.scope')}</span></h2>
      {visible.map(check => <ClaimRow key={check.id} {...{ report, check, selected, select }} />)}
    </section>}
    {current && <Aside report={report} check={current} close={close} />}
  </>;
}

export function NumberReview({ report, audit, selected, select, back, picker, closeSource }: Props & {
  picker: React.ReactNode; back: () => void; closeSource?: () => void;
}) {
  const { t } = useTranslation();
  const checks = audit.checks!;
  const [filter, setFilter] = useState(checks.blocked ? 'issues' : 'all');
  const [editing, edit] = useState('');
  const [draft, change] = useState('');
  const [occupied, warn] = useState(false);
  const navigate = useSetAtom(desktopPageAtom);
  const showSource = useRef<HTMLButtonElement>(null);
  const rework = useSetAtom(returnForEvidence);
  const groups = {
    issues: checks.claims.filter(c => c.status === 'contradicted' || c.reason && c.reason !== 'unsupported'),
    supported: checks.claims.filter(c => c.status === 'supported'), all: checks.claims,
  };
  const rows = groups[filter as keyof typeof groups];
  const current = rows.find(c => c.id === selected) ?? rows[0];
  const conflict = current?.status === 'contradicted';
  const sentence = current?.section != null && report.sections[current.section];
  const pick = (id: string) => { edit(''); select(id); };
  return <article className="td-document tv-review" data-testid="number-review" data-report-id={report.id}>
    <div className="td-title">
      <button className="td-link" onClick={back} data-testid="checks-back"><ArrowLeft size={16} />{t('research.returnReport')}</button>
      {picker}
      <button className="td-outline" onClick={audit.reload} disabled={audit.busy}><RotateCw size={15} />{t('checks.refresh')}</button>
    </div>
    <div className="td-row tv-title"><h1>{t(checks.blocked ? 'checks.why' : 'checks.title')}</h1>
      {checks.blocked && <b className="tv-bad">{t('checks.blocked')}</b>}</div>
    <div className="td-document-meta">{report.symbol} · {new Date(report.generatedAt).toLocaleString()} · {t('checks.count', { count: checks.claims.length })}</div>
    <div className="td-doc-tabs">
      {Object.entries(groups).map(([key, values]) => <button key={key} data-testid={'checks-' + key}
        aria-pressed={key === filter} onClick={() => { setFilter(key); if (values.length) pick(values[0].id); }}>
        {t('checks.' + key)} {values.length}</button>)}
      <details className="tv-rules"><summary>{t('checks.rules')}</summary><p>{t('checks.ruleText')}</p></details>
    </div>
    {current ? <>
      <section className="tv-card" data-testid="check-comparison">
        <div className="td-row"><h2>{label(current, report, t)}</h2>
          <small>{t('checks.semantic')} · {t('checks.' + current.semantic)}</small></div>
        {current.expected ? <div className="tv-pair">
          <div className={conflict ? 'tv-negative' : 'tv-standard'}><b>{t('checks.draft')}</b>
            <strong>{current.draft} <small>{current.unit}</small></strong>
          <small>{sentence ? sentence.title : current.sources[0]?.period} · #{checks.claims.indexOf(current) + 1}</small></div>
          <span><ArrowRightLeft size={20} />{conflict && Number(current.expected) !== 0 &&
            '× ' + Number((Number(current.draft) / Number(current.expected)).toFixed(4))}</span>
          <div className="tv-positive"><b>{t('checks.original')}</b>
            <strong>{current.expected} <small>{current.unit}</small></strong>
            <small>{current.sources.map(s => s.field).join(' / ')}</small></div>
        </div> : <p>{t('checks.' + (current.reason || 'missing'))}</p>}
        <div className="td-row"><small>{conflict ? t('checks.different') : t('checks.' + current.status)}</small>
          <button ref={showSource} data-testid="check-show-source" className="td-link" onClick={() => pick(current.id)}>{t('checks.show')}</button></div>
      </section>
      {sentence && <section className="tv-impact">
        <h2>{t(conflict ? 'checks.suggest' : 'checks.paragraph')}<span>{sentence.title}{current.inSummary && ' · ' + t('checks.summary')}</span></h2>
        <p className={conflict ? 'tv-negative' : 'tv-standard'}>{conflict ? '−　' : ''}{sentence.summary}</p>
        {conflict && current.expected && current.draft && <p className="tv-positive">＋　{sentence.summary.replace(
          new RegExp('(' + (current.id === 'pe' ? '市盈率 |P/E ' : current.id === 'pb' ? '市净率 |P/B ' : 'PE-TTM ') + ')' +
            current.draft.replace('.', '\\.')), '$1' + current.expected)}</p>}
        {current.inSummary && <details><summary>{t('checks.affected')}</summary>{report.summary}</details>}
      </section>}
      {current.editable && !checks.blocked && (editing !== current.id ?
        <button className="td-link" data-testid="check-edit" onClick={() => { edit(current.id); change(current.draft ?? ''); }}>{t('checks.edit')}</button>
        : <form className="tv-edit" onSubmit={e => { e.preventDefault(); void audit.run({
          action: 'draft', claimId: current.id, reportId: report.id, value: draft,
        }); }}>
          <input aria-label={t('checks.draft')} data-testid="draft-value" pattern="[0-9]{1,12}([.][0-9]{1,8})?" value={draft}
            required onChange={e => change(e.target.value)} />
          <button className="td-primary" data-testid="draft-save" disabled={audit.busy || !(Number(draft) > 0) ||
            Number(draft) === Number(current.draft)}>{t('checks.newVersion')}</button>
          <button type="button" className="td-link" onClick={() => edit('')}>{t('common.cancel')}</button>
        </form>)}
      {closeSource && <Aside report={report} check={current} close={() => {
        closeSource();
        showSource.current?.focus();
      }} />}
    </> : <p>{t('checks.empty')}</p>}
    {rows.length > 1 && <div className="tv-list">{rows.map(check =>
      <ClaimRow key={check.id} {...{ report, check, selected: current.id, select: pick }} />)}</div>}
    <details><summary>{t('checks.history')}</summary>
      <p>{report.id}</p><p>{report.verification?.parentId} {report.verification?.field}</p>
    </details>
    {occupied && <p role="alert">{t('checks.occupied')}</p>}
    <footer className="td-actions"><small>{checks.blocked ? <LockKeyhole size={16} /> : <CheckCircle2 size={16} />}
      {t(checks.blocked ? 'checks.locked' : 'checks.scope')}</small>
      <button className="td-outline" data-testid="checks-rework" onClick={() => {
        if (report.plan && rework(report.plan.request)) navigate('entry');
        else warn(true);
      }}>{t('checks.rework')}</button>
      {conflict && current.editable && <button className="td-primary" data-testid="checks-correct" disabled={audit.busy}
        onClick={() => void audit.run({ action: 'correct', reportId: report.id, claimId: current.id })}>
        {t('checks.correct')}<ArrowRight size={16} /></button>}
    </footer>
  </article>;
}
