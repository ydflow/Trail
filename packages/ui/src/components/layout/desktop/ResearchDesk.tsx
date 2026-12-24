import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight, ClipboardCheck, NotebookPen, ChartNoAxesCombined, ChevronRight, CircleCheck, CircleDot, FileText,
  FolderClosed, Globe2, Sparkle, Waypoints,
} from 'lucide-react';
import {
  mainlandSourceRevisionAtom, workspaceRefreshAtom,
  activeSessionIdAtom, focusedRunIdAtom, selectedReportAtom, workspaceContextAtom, desktopPageAtom, selectDesktopSymbolAtom,
} from '../../../atoms';
import { researchRunsAtom, TERMINAL_RUN_STATUSES } from '../../../atoms/researchAtoms';
import { useFinagentClient } from '../../../client';
import { loadPulseSnapshot, type PulseMarketIndex } from '../../../client/pulse';
import { readPersisted } from '../../../lib/persistedPrefs';
import { mergeRun } from '../../research/useRunFeed';
import { DEFAULT_STRATEGY_ID, strategyNameKey } from '../../research/StrategyPicker';
import { DeskStart } from './DeskStart';
import { useMode, useOpenSettings } from './DeskMode';
import { DraftLink, NextLink, SampleLink, StartCard, WorkspaceStatus } from './WorkspaceStart';
import { Sparkline } from './Sparkline';
import { openReviewAtom, openTrackingAtom } from '../../../atoms';
import { formatNumber } from '@finagent/i18n';
import { useQuote, type DesktopIndex, type useWatchlist } from './useDesktopData';

const formatPrice = (value?: number) => formatNumber(value, undefined, { minimumFractionDigits: 2 });

export interface DeskProps extends ReturnType<typeof useWatchlist> { index: DesktopIndex }

export function ResearchDesk({ index, watchlist, names, series, toolbar }: DeskProps & { toolbar?: HTMLDivElement | null }) {
  const [indices, showIndices] = useState(false);
  const { t, i18n } = useTranslation();
  const navigate = useSetAtom(desktopPageAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const store = useStore();
  const client = useFinagentClient();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(false);
  const review = useSetAtom(openReviewAtom);
  const pending = index.archive?.find(v => v.pending);
  const track = useSetAtom(openTrackingAtom);
  const event = index.tracking?.events.find(e => e.next && !e.decision);
  const openPending = () => event && event.symbol === pending?.symbol && event.reportId === pending.id ? track({ symbol: event.symbol, reportId: event.reportId, eventId: event.id })
    : pending && review({ symbol: pending.symbol, reportId: pending.id });
  const report = index.reports?.[0];
  const symbol = report?.symbol ?? watchlist[0];
  const active = index.runs?.find(run => run.symbol === symbol && !(run.status in TERMINAL_RUN_STATUSES));
  const strategyId = symbol ? readPersisted('lastStrategy.' + symbol, report?.strategyId ?? DEFAULT_STRATEGY_ID) : undefined;
  async function start() {
    if (!symbol || starting) return;
    setError(false);
    setStarting(true);
    try {
      const result = active ? { ok: true as const, data: active } : await client.research?.start({ symbol, strategyId });
      if (!result?.ok) throw new Error();
      if (store.get(desktopPageAtom) !== 'desk') return;
      const run = result.data;
      store.set(researchRunsAtom, runs => runs.some(item => item.id === run.id) ? runs : mergeRun(runs, run));
      select(symbol, 'research');
      store.set(focusedRunIdAtom, run.id);
    } catch {
      setError(true);
    } finally { setStarting(false); }
  }
  const mode = useMode();
  const settings = useOpenSettings();
  const first = index.versions?.length === 0 && index.runs?.length === 0 && !index.reviews && !event && !index.incomplete;
  const hasQuotes = !mode || !!mode.feed;
  const visible = hasQuotes ? watchlist.slice(0, 4) : [];
  const others = watchlist.filter(item => item !== symbol).slice(0, 2);
  if (index.loading && !report) return <WorkspaceStatus/>;
  const market = <>
    {toolbar && createPortal(<button data-testid="desk-indices"
      onClick={() => showIndices(!indices)}><Globe2 size={15} />
      {t(indices ? 'navigation.following' : 'navigation.indices')}</button>, toolbar)}
    {indices ? <IndexCards /> : visible.length > 0 && <section className="td-market" aria-label={t('navigation.following')}>
      {visible.map(item => <QuoteCard key={item} symbol={item} name={names[item]} closes={series[item]} />)}
    </section>}
  </>;
  if (first) return <div className="td-content td-desk">{market}<DeskStart/></div>;
  if (!report && !index.reviews && !event && !pending) return <div className="td-content td-desk">
    {market}
    {(!index.versions || index.incomplete) && <WorkspaceStatus error={t('workspaceStart.graphFailed')}/>}
    {index.runs?.length ? <ResearchList page="tasks" index={index} names={names}/>
      : !index.runs && index.versions && !index.incomplete ? <WorkspaceStatus error={t('navigation.loadFailed')}/> : null}
  </div>;
  return <div className="td-content td-desk">
    {market}
    {!hasQuotes && !indices && <div className="td-row ws-missing">
      {t('workspaceStart.noQuotes')}<NextLink onClick={() => settings('connections')}>{t('workspaceStart.feeds')}</NextLink>
    </div>}
    <section className="td-card td-focus">
      <div className="td-row">
        <h2><Sparkle className="td-gem" size={22} />{t('navigation.todayFocus')}</h2>
        <button className="td-link" data-testid="desk-reviews" onClick={() => pending
          ? openPending() : index.firstReviewSymbol
          ? select(index.firstReviewSymbol, 'thesis') : navigate('thesis')}>{t('navigation.reviewNeeded')}
          {index.reviews !== null && <b>{index.reviews}</b>}<ChevronRight size={15} />
        </button>
      </div>
      <div className="td-highlight">
        <div>
          <div className="td-meta">
            {symbol && <b>{names[symbol] || symbol}</b>}
            {report ? <span>{t('navigation.latestReport')} · {new Date(report.generatedAt).toLocaleDateString(i18n.language)}</span> : names[symbol ?? ''] ? symbol : null}
          </div>
          <h2>{report ? t('research.reportFor', { symbol: report.symbol }) : t('navigation.startHere')}</h2>
          <p title={report?.summary}>{report?.summary || t('navigation.startHint')}</p>
          <div className="td-actions">
            {pending && pending.symbol === report?.symbol && <button className="td-primary" data-testid="desk-compare"
              onClick={openPending}>{t(event && event.reportId === pending.id ? 'tracking.notice' : 'decisions.compare')} · {pending.pending}</button>}
            {symbol && <button className={pending && pending.symbol === report?.symbol ? 'td-outline' : 'td-primary'} data-testid="desk-start" disabled={starting}
              onClick={() => void start()}>{t(starting ? 'research.starting' : active ? 'research.viewProgress' : 'research.deepResearch')}
              <ArrowUpRight size={15} />
            </button>}
            {report && <button className="td-outline" onClick={() => select(report.symbol, 'graph', report.id)}>
              <Waypoints size={16} />{t('navigation.openGraph')}
            </button>}
            <button className={report ? 'td-outline' : 'td-primary'} onClick={() => symbol ? select(symbol, 'research', report?.id) : navigate('entry')}>
              {t(symbol ? 'navigation.openResearch' : 'navigation.entry')}<ChevronRight size={14} />
            </button>
          </div>
          {error && <p role="alert">{t('research.notAvailable')}</p>}
        </div>
        {symbol && visible.includes(symbol) && <DailyChart symbol={symbol} closes={series[symbol]} />}
      </div>
      {hasQuotes && others.map((item, i) => <WatchSummary key={item} symbol={item} name={names[item]} alternate={i === 1} />)}
    </section>
    <div className="td-pair">
      <ResearchList page="archive" index={index} names={names} preview />
      <ResearchList page="tasks" index={index} names={names} preview />
    </div>
  </div>;
}

function IndexCards() {
  const { t } = useTranslation();
  const settings = useOpenSettings();
  const client = useFinagentClient();
  const revision = useAtomValue(workspaceRefreshAtom);
  const source = useAtomValue(mainlandSourceRevisionAtom);
  const [rows, setRows] = useState<PulseMarketIndex[]>();
  React.useEffect(() => {
    let active = true;
    setRows(undefined);
    // Ask only when opened. No personal context or demo fallback on this surface.
    void loadPulseSnapshot(client).then(snapshot => {
      if (active) setRows(snapshot?.indices?.filter(row => Number.isFinite(row.lastPrice)) ?? []);
    });
    return () => { active = false; };
  }, [client, revision, source]);
  if (!rows) return <p role="status">{t('navigation.pending')}</p>;
  if (!rows.length) return <div className="td-row ws-missing" role="status" data-testid="desk-indices-unavailable">
    {t('today.indexQuotesUnavailable')}<NextLink onClick={() => settings('connections')}>{t('workspaceStart.connect')}</NextLink>
  </div>;
  return <section className="td-market" aria-label={t('navigation.indices')}>
    {rows.map(({ symbol, name, lastPrice, changePercent: change }) => <article key={symbol} className="td-quote"
      data-testid="desk-index" data-index={symbol} data-direction={!change ? 'flat' : change > 0 ? 'up' : 'down'}>
      <div className="td-row"><span>{name}</span><span>{symbol}</span></div>
      <strong>{formatPrice(lastPrice)}</strong>
      <small>{change != null && Number.isFinite(change) ? (change > 0 ? '+' : '') + change.toFixed(2) + '%' : '—'}</small>
    </article>)}
  </section>;
}

function DailyChart({ symbol, closes }: { symbol: string; closes?: number[] }) {
  const { t } = useTranslation();
  const { direction } = useQuote(symbol);
  return <div className="td-daily" data-direction={direction}>
    {closes && closes.length > 1 ? <>
      <span>{symbol} · {t('navigation.dailyPrices', { count: closes.length })}</span>
      <Sparkline closes={closes} />
      <div className="td-row"><span>{formatPrice(closes[0])}</span><b>{formatPrice(closes.at(-1))}</b></div>
    </> : <span>{t(closes ? 'navigation.noHistory' : 'navigation.pending')}</span>}
  </div>;
}

function QuoteCard({ symbol, name, closes }: { symbol: string; name?: string; closes?: number[] }) {
  const { t, i18n } = useTranslation();
  const select = useSetAtom(selectDesktopSymbolAtom);
  const { quote, direction, change, loading, stale } = useQuote(symbol);
  return <button className="td-quote" data-direction={direction} data-ticker={symbol} onClick={() => select(symbol)}
    title={quote?.timestamp ? symbol + ' · ' + t('navigation.quoteAsOf', {
      time: new Date(quote.timestamp * 1000).toLocaleString(i18n.language),
    }) : symbol}>
    <div className="td-row"><span>{name || symbol}</span><ChevronRight size={13} /></div>
    <strong>{quote ? formatPrice(quote.lastPrice) : '—'}</strong>
    {stale ? <em>{t('navigation.quoteStale')}</em>
      : <small>{quote ? change : t(loading ? 'navigation.pending' : 'navigation.missingQuote')}</small>}
    {!stale && quote && <Sparkline closes={closes} />}
  </button>;
}

function WatchSummary({ symbol, name, alternate }: { symbol: string; name?: string; alternate: boolean }) {
  const { t } = useTranslation();
  const { quote, change, direction, stale } = useQuote(symbol);
  const select = useSetAtom(selectDesktopSymbolAtom);
  return <button className="td-summary" onClick={() => select(symbol)}>
    <span className="td-tile">{alternate ? <ChartNoAxesCombined size={18} /> : <Globe2 size={18} />}</span>
    <strong>{name || symbol}</strong>{name && name !== symbol && symbol}
    <span className="td-flex" />
    {stale && t('navigation.quoteStale')}
    {quote ? <b data-direction={direction}>{change}</b> : t('navigation.missingQuote')}<ChevronRight size={14} />
  </button>;
}

interface ListProps {
  page: 'archive' | 'tasks';
  index: DesktopIndex;
  names: Record<string, string>;
  preview?: boolean;
  resume?: boolean;
}

function TaskSteps() {
  const { t } = useTranslation();
  return <ol className="ws-steps">
    {Object.entries({ draft: NotebookPen, plan: ClipboardCheck, report: FileText }).map(([key, Icon]) =>
      <li key={key}>
        <span><Icon size={18}/></span>
        <strong>{t('workspaceStart.' + key + 'Step')}</strong>
        <p>{t('workspaceStart.' + key + 'Help')}</p>
      </li>)}
  </ol>;
}

export function ResearchList({ page, index, names, preview, resume }: ListProps) {
  const { t, i18n } = useTranslation();
  const select = useSetAtom(selectDesktopSymbolAtom);
  const navigate = useSetAtom(desktopPageAtom);
  const focus = useSetAtom(focusedRunIdAtom);
  const setRuns = useSetAtom(researchRunsAtom);
  const archive = page === 'archive';
  const tasks = preview ? index.runs?.slice().sort((a, b) =>
    Number(a.status in TERMINAL_RUN_STATUSES) - Number(b.status in TERMINAL_RUN_STATUSES)) : index.runs;
  const items = archive ? (preview ? index.reports : index.versions) : tasks;
  const sources = new Map(index.runs?.map(run => [run.reportId, run]));
  const numbers = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const version of (index.allVersions ?? index.versions ?? []).slice().reverse()) {
    const number = (counts.get(version.symbol) ?? 0) + 1;
    counts.set(version.symbol, number);
    numbers.set(version.id, number);
  }
  if (!preview && !archive && !items?.length) return <div data-testid="desktop-list-tasks">
    {index.loading || !items ? <WorkspaceStatus error={index.loading ? undefined : t('navigation.loadFailed')}/> :
      <StartCard kind="tasks" footer={<TaskSteps/>}>
        <DraftLink/><SampleLink/>
        {!!index.versions?.length && <NextLink onClick={() => navigate('archive')}>{t('navigation.archive')}</NextLink>}
      </StartCard>}
  </div>;
  return <section className={'td-card td-list' + (resume ? ' td-resume' : '')} data-testid={'desktop-list-' + page}>
    <div className="td-row">
      <h2>{t(resume ? 'navigation.continueResearch' : 'navigation.' + page)}</h2>
      {preview ? <button className="td-link" onClick={() => navigate(page)}>{t('navigation.all')}<ChevronRight size={15} /></button>
        : <span>{t(archive ? 'navigation.reportScope' : 'navigation.taskScope')}</span>}
    </div>
    {archive && index.incomplete && <p role="status" className="td-badge">{t('research.reportUnavailable')}</p>}
    {!items?.length && !(archive && index.incomplete) && <div className="td-empty">
      {t(index.loading ? 'navigation.pending' : !items ? 'navigation.loadFailed' : archive ? 'workspaceStart.archivedHint' : 'workspaceStart.inactiveTask')}
      {items && !preview && <button className="td-link" onClick={() => navigate('entry')}>{t('navigation.entry')}<ChevronRight size={14} /></button>}
    </div>}
    {items?.slice(0, preview ? 3 : undefined).map(item => {
      const report = 'generatedAt' in item;
      const time = report ? item.generatedAt : item.startedAt;
      const reportId = report ? item.id : item.reportId;
      const source = report ? sources.get(reportId) : item;
      const status = source?.status;
      return <button key={item.id} className="td-item" data-item={item.symbol}
        data-report-id={reportId} data-run-id={source?.id} onClick={() => {
          select(item.symbol, 'research', reportId);
          if (!reportId && source) {
            setRuns(current => mergeRun(current, source));
            focus(source.id);
          }
        }}>
        {report && <FolderClosed size={18} />}
        <div>
          <strong>{names[item.symbol] || item.symbol}
            {names[item.symbol] && names[item.symbol] !== item.symbol && <small>{item.symbol}</small>}
            {reportId && numbers.has(reportId) && <small>v{numbers.get(reportId)}</small>}
          </strong>
          <span>
            {!report && status && <b className="td-badge" data-status={status}>{t('research.runStatus.' + status)}</b>}
            {!report && <>{item.completedCapabilities.length} / {item.plannedCapabilities.length} </>}
            {source?.plan?.request.question || ('summary' in item ? String(item.summary) : report && t(strategyNameKey(source?.strategyId)))}
          </span>
        </div>
        {(!preview || archive) && <time>{new Date(time).toLocaleString(i18n.language, {
          month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: preview ? undefined : '2-digit',
        })}</time>}
        {!archive && (status === 'completed' ? <CircleCheck className="td-done" size={16} /> : <CircleDot size={16} />)}
        {resume && <ChevronRight size={14} />}
      </button>;
    })}
  </section>;
}

export function AssistantIntro({ index }: { index: DesktopIndex }) {
  const { t } = useTranslation();
  const session = useAtomValue(activeSessionIdAtom);
  const { activeSymbol: active, comparisonSymbols, research } = useAtomValue(workspaceContextAtom);
  const page = useAtomValue(desktopPageAtom);
  const navigate = useSetAtom(desktopPageAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const selection = useAtomValue(selectedReportAtom);
  const reportId = research?.reportId ?? selection?.reportId;
  const report = active && !comparisonSymbols && !research?.runId && (reportId
    ? index.versions?.find(item => item.symbol === active && item.id === reportId)
    : index.reports?.find(item => active === item.symbol));
  const task = research?.runId && index.runs?.find(item => item.id === research.runId);
  const mode = useMode();
  const settings = useOpenSettings();
  if (!session && !task && !report && mode && !mode.ai && !index.loading && !index.versions?.length && page !== 'settings') {
    return <div className="td-agent-note">
      <h2><Sparkle className="td-gem" size={21}/>{t('workspaceStart.assistantIntro')}</h2>
      <p>{t('workspaceStart.' + (['archive', 'tasks', 'thesis', 'evaluation'].includes(page) ? page + 'Hint' : 'promptHint'))}</p>
      <button onClick={() => settings('llm')}>{t('workspaceStart.models')}<ArrowUpRight size={15}/></button>
    </div>;
  }
  return <><div className="td-agent-note">
    <h2><Sparkle className="td-gem" size={21} />{active || t('navigation.' + page)} · {t('navigation.agentContext')}</h2>
    <p>{t(session ? 'navigation.agentHint' : 'navigation.noSession')}</p>
    {task ? <p>{t('research.runStatus.' + task.status)} · {task.completedCapabilities.length} / {task.plannedCapabilities.length}</p>
      : <button onClick={() => report ? select(report.symbol, 'research', report.id) : navigate('entry')}>
      <FileText size={15} />{report ? t('research.reportFor', { symbol: report.symbol }) : t('navigation.entry')}
      <ArrowUpRight size={15} />
    </button>}
  </div>
    {session && <h3 className="td-ask">{t('navigation.draftQuestions')}</h3>}
  </>;
}
