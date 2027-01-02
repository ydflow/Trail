import React, { useEffect, useRef, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { isMainlandStockSymbol, type ResearchReport, type ResearchRunCommand, type ResearchRunSummary, type StrategyId } from '@finagent/core';
import { activeSymbolAtom, desktopEnabledAtom, desktopPageAtom, focusedRunIdAtom, liveTraceAtom, navSectionAtom, selectedReportAtom, workspaceRefreshAtom } from '../../atoms';
import { pendingResearchStrategyAtom, researchOriginAtom } from '../../atoms/discoverAtoms';
import {
  researchReportAtom,
  researchLoadingAtom,
  startResearch,
  researchRunsAtom,
  loadResearchRuns,
  loadResearchReport,
  TERMINAL_RUN_STATUSES,
} from '../../atoms/researchAtoms';
import { saveThesisFromReport } from '../../client/thesis';
import { mergeRun, mergeSnapshot, useRunFeed } from './useRunFeed';
import { ResearchDocument } from './ResearchDocument';
import { ResearchProgress } from './RunProgress';
import { RunTrace } from './RunTrace';
import { ReportComparison, useReportVersions, VersionPicker } from './ReportVersions';
import { ResearchReportView } from './ResearchReportView';
import { ResearchMarketWorkspace } from './ResearchMarketWorkspace';
import { quoteCurrency } from '../workspace/quoteCurrency';
import { DEFAULT_STRATEGY_ID, StrategyPicker } from './StrategyPicker';
import { NextAction } from '../primitives/NextAction';
import { readPersisted, writePersisted } from '../../lib/persistedPrefs';
import { ContentReveal } from '../motion/ContentReveal';
import { useFinagentClient } from '../../client';

/** Ticker plus market suffix; US tickers may carry a class letter, e.g. `BRK.B.US`. */
const SUFFIXED_SYMBOL = /^(?:[A-Z0-9]{1,6}\.(?:US|HK|SG|HAS)|[A-Z]{1,6}\.[A-Z]\.US)$/;

/**
 * Mainland codes follow the shared rule (`600519.SH`, `300750.SZ`), so `ABC.SH`
 * stays invalid here as it is in the watchlist; US share classes are the other
 * addition over the old entry regex.
 */
function isValidEntrySymbol(value: string): boolean {
  return isMainlandStockSymbol(value) || SUFFIXED_SYMBOL.test(value);
}

/** localStorage key for the last strategy chosen for a symbol (V9 §20). */
function lastStrategyKey(symbol: string): string {
  return `lastStrategy.${symbol}`;
}

/** Deep Research entry: run history for the focused symbol + start/cancel + report. */
export const ResearchPanel: React.FC = () => {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const symbol = useAtomValue(activeSymbolAtom);
  const setActiveSymbol = useSetAtom(activeSymbolAtom);
  const setNavSection = useSetAtom(navSectionAtom);
  const desktop = useAtomValue(desktopEnabledAtom);
  const store = useStore();
  const [focusedId, focusRun] = useAtom(focusedRunIdAtom);
  const [trace, setTrace] = useAtom(liveTraceAtom);
  const { runs, setRuns, activeRun } = useRunFeed(symbol);
  const focused = runs.find(run => run.id === focusedId && run.symbol === symbol);
  const [selection, setSelection] = useAtom(selectedReportAtom);
  const refresh = useAtomValue(workspaceRefreshAtom);
  const [report, setReport] = useAtom(researchReportAtom);
  const [loading, setLoading] = useAtom(researchLoadingAtom);
  const [error, setError] = useState<string | null>(null);
  const [strategyId, setStrategyId] = useState<StrategyId>(DEFAULT_STRATEGY_ID);
  const [pendingStrategy, setPendingStrategy] = useAtom(pendingResearchStrategyAtom);
  const [researchOrigin, setResearchOrigin] = useAtom(researchOriginAtom);
  const [recommendedStrategy, setRecommendedStrategy] = useState<StrategyId | null>(null);
  const [symbolInput, setSymbolInput] = useState('');
  const [symbolError, setSymbolError] = useState<string | null>(null);
  const [failedReportId, setFailedReportId] = useState<string | null>(null);
  const [reportAttempt, setReportAttempt] = useState(0);
  const [listing, setListing] = useState<{ symbol: string; currency?: string } | null>(null);
  useEffect(() => {
    let alive = true;
    setListing(null);
    if (symbol) void client.market.getStaticInfo(symbol).then((result) => {
      if (alive && result.ok && result.data.symbol === symbol) setListing(result.data);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [client, symbol]);

  // Discover → Research: a candidate card carries a recommended strategy.
  useEffect(() => {
    if (pendingStrategy) {
      setStrategyId(pendingStrategy);
      setRecommendedStrategy(pendingStrategy);
      setPendingStrategy(null);
      return;
    }
    // No recommendation: reuse the last strategy the user ran for this
    // symbol, so repeated research doesn't force a re-selection (V9 §20).
    if (symbol) {
      const last = readPersisted<StrategyId | null>(lastStrategyKey(symbol), null);
      if (last) setStrategyId(last);
    }
  }, [pendingStrategy, setPendingStrategy, symbol]);

  const autoFocus = useRef(!symbol);
  useEffect(() => {
    if (!autoFocus.current || !runs.length) return;
    autoFocus.current = false;
    const valid = runs.filter(run => isValidEntrySymbol(run.symbol));
    const recent = valid.find(run => run.status === 'interrupted' || !(run.status in TERMINAL_RUN_STATUSES)) ?? valid[0];
    if (recent) setActiveSymbol(current => current ?? recent.symbol);
  }, [runs, setActiveSymbol]);

  const versions = useReportVersions(symbol, runs, refresh + reportAttempt);
  const pinned = selection?.symbol === symbol ? selection.reportId : focused?.reportId;
  const targetId = pinned ?? (desktop && (focusedId || activeRun) ? undefined : versions[0]?.id);
  const position = versions.findIndex(v => v.id === targetId);
  const previous = position >= 0 ? versions[position + 1] : undefined;
  const selectVersion = (reportId: string) => {
    if (symbol) setSelection({ symbol, reportId });
  };
  useEffect(() => {
    let alive = true;
    setFailedReportId(null);
    setReport(current => !desktop && !pinned && current?.symbol === symbol && current.id !== targetId ? current : null);
    if (targetId) {
      void loadResearchReport(targetId).then((loaded) => {
        if (!alive) return;
        if (loaded?.symbol === symbol && loaded?.id === targetId) {
          setReport(loaded);
          setFailedReportId(null);
        } else {
          setFailedReportId(targetId);
        }
      });
    }
    return () => { alive = false; };
  }, [symbol, desktop, pinned, targetId, reportAttempt, refresh, setReport]);

  const handleStart = async (targetSymbol = symbol, strategy = strategyId) => {
    if (!targetSymbol || loading || activeRun) return;
    setSelection(null);
    setLoading(true);
    setError(null);
    try {
      const started = await startResearch({ symbol: targetSymbol, strategyId: strategy });
      if (started) {
        setRuns(current => current.some(run => run.id === started.id) ? current : mergeRun(current, started));
        if (desktop && store.get(desktopPageAtom) === 'research' && store.get(activeSymbolAtom) === targetSymbol &&
          !store.get(selectedReportAtom) && !store.get(focusedRunIdAtom)) focusRun(started.id);
        // Remember this strategy for the symbol so the next run defaults to it.
        writePersisted(lastStrategyKey(targetSymbol), strategy);
      } else {
        setError(t('research.notAvailable'));
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  };

  const handleStrategyChange = (next: StrategyId): void => {
    setStrategyId(next);
    if (symbol) writePersisted(lastStrategyKey(symbol), next);
  };

  /** V9: start research directly from the no-symbol entry point. */
  const handleSymbolEntrySubmit = () => {
    const value = symbolInput.trim().toUpperCase();
    if (!isValidEntrySymbol(value)) {
      setSymbolError(t('research.symbolEntry.invalid'));
      return;
    }
    setSymbolError(null);
    setActiveSymbol(value);
    setSymbolInput('');
    void handleStart(value);
  };

  const stillHere = () => store.get(desktopEnabledAtom) === desktop && store.get(activeSymbolAtom) === symbol &&
    store.get(selectedReportAtom) === selection && store.get(focusedRunIdAtom) === focusedId &&
    (!desktop || store.get(desktopPageAtom) === 'research');

  const handleCancel = async (task = activeRun) => {
    if (!task || loading) return;
    setError(null);
    setLoading(true);
    try {
      const response = await client.research?.cancel({ runId: task.id });
      if (!response?.ok && stillHere()) setError(t('research.cancelFailed'));
    } catch { if (stillHere()) setError(t('research.cancelFailed')); }
    finally { setLoading(false); }
  };

  // The host may emit a newer revision or complete a retry before resolving the command.
  const handleControl = async (task: ResearchRunSummary, command: ResearchRunCommand) => {
    if (loading || !client.research?.control) return false;
    setLoading(true);
    setError(null);
    try {
      const result = await client.research.control(task.id, command);
      if (!result.ok) {
        if (stillHere()) setError(t('research.' + result.error.code, t('run.controlError')));
        return false;
      }
      const next = result.data;
      const retry = command.action === 'retry';
      if (next.symbol !== task.symbol || (retry ? next.id === task.id : next.id !== task.id)) {
        if (stillHere()) setError(t('run.controlError'));
        return false;
      }
      setRuns(current => mergeRun(current, next));
      if (retry && stillHere()) {
        setSelection(null);
        focusRun(next.id);
      }
      return true;
    } catch {
      if (stillHere()) setError(t('run.controlError'));
      return false;
    } finally { setLoading(false); }
  };

  const currentReport = report?.symbol === symbol && report?.id === targetId ? report : null;
  const reportStatus = targetId && !currentReport
    ? (failedReportId === targetId ? 'failed' : 'loading') : undefined;

  const visibleReport = currentReport ?? (!pinned && report?.symbol === symbol && report.id !== targetId ? report : null);
  const comparison = currentReport && previous ? <ReportComparison key={JSON.stringify([previous.id, currentReport.id])}
    current={currentReport} previous={previous} number={versions.length - position} /> : null;
  const picker = targetId && <VersionPicker versions={versions} id={targetId} onSelect={selectVersion} />;

  /** V9: return to the section the user came from (Discover results / Portfolio). */
  const handleBackToOrigin = (): void => {
    const origin = researchOrigin;
    if (!origin) return;
    setNavSection(origin.from);
    setResearchOrigin(null);
  };

  const symbolRuns = runs.filter((run) => run.symbol === symbol);
  const recoverableRuns = runs.filter((run) => (!symbol || run.symbol === symbol) &&
    (run.status === 'interrupted' || (run.status === 'failed' && run.error)));

  const handleRecovery = async (runId: string, action: 'resume' | 'restart' | 'discard') => {
    const page = store.get(desktopPageAtom);
    const section = store.get(navSectionAtom);
    const stillHere = () => store.get(desktopEnabledAtom) === desktop && store.get(desktopPageAtom) === page &&
      store.get(navSectionAtom) === section && store.get(activeSymbolAtom) === symbol &&
      store.get(selectedReportAtom) === selection && store.get(focusedRunIdAtom) === focusedId;
    setLoading(true);
    setError(null);
    try {
      const method = client.research?.[action];
      if (!method) throw new Error(t('research.notAvailable'));
      const result = await method({ runId });
      if (!result.ok) throw new Error(desktop ? t('research.' + result.error.code, t('run.controlError')) : result.error.message);
      if (action !== 'discard' && result.data && stillHere()) {
        setSelection(null);
        const recovered = result.data as ResearchRunSummary;
        setRuns(current => mergeRun(current, recovered));
        setActiveSymbol(recovered.symbol);
        if (desktop) focusRun(recovered.id);
      }
      // A progress event can arrive while the recovery snapshot is in transit.
      const before = new Set(store.get(researchRunsAtom));
      const snapshot = await loadResearchRuns();
      if (snapshot.length) setRuns(current => mergeSnapshot(current, before, snapshot));
      if (action === 'discard' && desktop && stillHere()) store.set(desktopPageAtom, 'tasks');
    } catch (caught) {
      if (stillHere()) setError(caught instanceof Error ? caught.message : String(caught));
    } finally { setLoading(false); }
  };

  const saveAction = currentReport && !currentReport.verification?.blocked && (
    <ReportSaveAction key={currentReport.id} report={currentReport}
      onView={() => { setNavSection('thesis'); selectVersion(currentReport.id); }} />
  );
  const task = focused ?? activeRun;
  const traced = trace && runs.find(run => run.id === trace.runId && run.symbol === symbol);
  if (desktop && trace && traced) {
    return <div className="td-scroll td-live-trace" data-testid="research-panel">
      <RunTrace summary={traced} initialStepId={trace.stepId} onBack={() => setTrace(null)} />
    </div>;
  }
  if (desktop && !pinned && task) {
    return <div className="td-scroll" data-testid="research-panel" key={task.id}>
      <ResearchProgress run={task} error={error} busy={loading || (!!activeRun && activeRun.id !== task.id)}
        control={client.research?.control && (command => handleControl(task, command))}
        onCancel={() => void handleCancel(task)} onTrace={stepId => setTrace({ runId: task.id, stepId })}
        onResume={client.research?.resume && (() => void handleRecovery(task.id, 'resume'))}
        onRestart={() => void (task.plan || task.status !== 'cancelled'
          ? handleRecovery(task.id, 'restart') : handleStart(task.symbol, task.strategyId))}
        onDiscard={client.research?.discard && (() => void handleRecovery(task.id, 'discard'))} />
    </div>;
  }
  if (desktop && pinned && currentReport) {
    const source = runs.find(run => run.reportId === pinned && run.symbol === symbol);
    const canRetry = source?.retryable && (source.status === 'failed' || source.status === 'partial') && client.research?.control;
    return <div className="td-scroll" data-testid="research-panel" key={pinned}>
      {researchOrigin && <button className="td-link mx-6 mt-4" data-testid="research-back-origin"
        onClick={handleBackToOrigin}>← {t('research.backToOrigin', { label: researchOrigin.label })}</button>}
      <ContentReveal testId="research-report-reveal">
        {error && <p role="alert" className="td-run-error">{error}</p>}
        <ResearchDocument report={currentReport} picker={<>{picker}
          {canRetry && <button type="button" data-testid="run-retry" className="td-outline" disabled={loading || !!activeRun}
            onClick={() => void handleControl(source, { action: 'retry' })}>{t('run.retry')}</button>}
        </>} comparison={comparison} previous={previous}
          save={saveAction} run={source} onRevision={id => {
            if (store.get(researchReportAtom)?.id !== currentReport.id || store.get(activeSymbolAtom) !== symbol) return;
            selectVersion(id);
            store.set(workspaceRefreshAtom, n => n + 1);
          }}
          onConfigure={() => setSelection(null)} />
      </ContentReveal>
    </div>;
  }

  return (
    <div className="trail-pilot-shell flex h-full flex-col" data-testid="research-panel">
      <div className="trail-research-topbar">
        <span className="trail-research-topbar-title">{t('research.workspace.title')}</span>
        <label className="trail-research-command-search">
          <Search className="h-3.5 w-3.5 shrink-0" />
          <input
            value={symbolInput}
            onChange={(event) => {
              setSymbolInput(event.target.value.toUpperCase());
              setSymbolError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleSymbolEntrySubmit();
            }}
            placeholder={t('research.workspace.searchPlaceholder')}
            aria-label={t('research.workspace.searchPlaceholder')}
          />
          <span className="trail-research-command-hint">⌘ K</span>
        </label>
        <span className="trail-research-topbar-market" data-testid="research-quote-currency" title={t('research.workspace.currencyHint')}>
          {t('research.workspace.currencyLabel')}: {(listing?.symbol === symbol && listing.currency) || quoteCurrency(symbol) || '—'}
        </span>
      </div>
      {/* The topbar entry answers while a symbol is already selected, so the
          error has to be readable there too; `SymbolEntry` is only mounted
          when nothing is selected. */}
      {symbol && symbolError && (
        <p role="alert" data-testid="research-topbar-symbol-error" className="mx-6 mt-2 text-[12px] text-destructive">
          {symbolError}
        </p>
      )}
      <div className="trail-pilot-research-header">
        <div>
          <h2 className="trail-pilot-research-title">{t('research.deepResearch')}</h2>
          <p className="trail-pilot-subtitle">
            {symbol
              ? t('research.subtitleFor', { symbol })
              : t('research.subtitleEmpty')}
          </p>
        </div>
        {symbol && (
          <div className="flex items-center gap-2">
            {activeRun && (
              <button
                onClick={() => void handleCancel()}
                className="mac-secondary-button rounded-[8px] px-3 py-1.5 text-[12px] font-semibold"
              >
                {t('research.stop')}
              </button>
            )}
            <button
              onClick={() => void handleStart()}
              disabled={!symbol || loading || Boolean(activeRun)}
              className="mac-primary-button rounded-[8px] px-3 py-1.5 text-[12px] font-semibold disabled:opacity-45"
            >
              {loading ? t('research.starting') : t('research.deepResearch')}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="mx-4 mt-3 flex items-start justify-between gap-3 rounded-[9px] border border-destructive/24 bg-destructive/6 px-3 py-2.5">
          <p className="text-[12.5px] text-destructive">{error}</p>
          <button
            type="button"
            onClick={() => setError(null)}
            className="shrink-0 rounded-[7px] border border-border px-2 py-1 text-[11.5px] font-medium text-foreground/68 hover:bg-foreground/6"
          >
            {t('common.close')}
          </button>
        </div>
      )}

      {researchOrigin && (
        <div className="px-4 pt-3">
          <button
            type="button"
            onClick={handleBackToOrigin}
            data-testid="research-back-origin"
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border px-2.5 py-1 text-[12px] font-medium text-foreground/72 transition-smooth hover:border-border-strong hover:text-foreground"
          >
            ← {t('research.backToOrigin', { label: researchOrigin.label })}
          </button>
        </div>
      )}

      <div className="trail-pilot-research-content">
        {recoverableRuns.map((run) => (
          <div key={run.id} data-testid="research-recovery" className="mb-3 rounded-xl border border-border bg-surface p-4">
            <p className="text-sm font-semibold">{t('research.recovery.title', { symbol: run.symbol })}</p>
            <p className="mt-1 text-xs text-text-muted">{t('research.recovery.saved', { count: run.completedCapabilities.length })}</p>
            {run.error && <p className="mt-1 text-xs text-destructive">{run.error}</p>}
            <div className="mt-3 flex gap-2">
              {(['resume', 'restart', 'discard'] as const).map((action) => (
                <button key={action} type="button" disabled={loading || Boolean(activeRun) || (action === 'resume' && !run.recoverable)}
                  onClick={() => void handleRecovery(run.id, action)}
                  className="mac-secondary-button rounded-lg px-3 py-1.5 text-xs disabled:opacity-45">
                  {t('research.recovery.' + action)}
                </button>
              ))}
            </div>
          </div>
        ))}
        {!symbol && <SymbolEntry error={symbolError} value={symbolInput} onChange={setSymbolInput} onSubmit={handleSymbolEntrySubmit} />}

        {picker}
        {symbol && (
          <ResearchMarketWorkspace
            selected={!!pinned}
            symbol={symbol}
            report={currentReport}
            reportStatus={reportStatus}
            onRetryReport={() => { setFailedReportId(null); setReportAttempt((attempt) => attempt + 1); }}
            activeRun={activeRun?.status ?? null}
            loading={loading}
            onStart={() => void handleStart()}
          />
        )}

        {symbol && !activeRun && (!report || report.symbol !== symbol) && (
          <div className="trail-research-strategy-section">
            <div className="trail-research-section-kicker">{t('research.researchStrategy')}</div>
            <StrategyPicker value={strategyId} onChange={handleStrategyChange} recommendedId={recommendedStrategy} />
          </div>
        )}

        {symbol && !activeRun && report && report.symbol === symbol && (
          <details className="trail-pilot-strategy-context">
            <summary>{t('research.researchStrategy')}</summary>
            <div className="pt-3">
              <StrategyPicker value={strategyId} onChange={handleStrategyChange} recommendedId={recommendedStrategy} />
            </div>
          </details>
        )}

        {activeRun && (
          <RunProgressCard key={activeRun.id} run={activeRun} />
        )}

        {visibleReport && (
          <ContentReveal testId="research-report-reveal">
            {(activeRun || !currentReport) && (
              <p className="mb-2 text-xs text-text-muted">
                {t('research.previousReport', { date: new Date(visibleReport.generatedAt).toLocaleString() })}
              </p>
            )}
            <ResearchReportView
              key={visibleReport.id}
              report={visibleReport}
              comparison={comparison}
              nextAction={!activeRun && !loading && saveAction}
            />
          </ContentReveal>
        )}

        {symbol && !activeRun && !visibleReport && (
          <RunHistory
            runs={symbolRuns}
            onSelect={selectVersion}
          />
        )}
      </div>
    </div>
  );
};

/** Each report owns its pending save and receipt, including across symbol switches. */
const ReportSaveAction: React.FC<{ report: ResearchReport; onView: () => void }> = ({ report, onView }) => {
  const { t } = useTranslation();
  const [state, setState] = useState<'ready' | 'saving' | 'saved' | 'failed'>('ready');
  const pending = useRef(false);
  async function save() {
    if (pending.current) return;
    pending.current = true;
    setState('saving');
    const created = await saveThesisFromReport(report);
    setState(created ? 'saved' : 'failed');
    pending.current = false;
  }
  if (state === 'saved' || state === 'saving') return (
    <div role="status" data-testid={state === 'saved' ? 'thesis-saved-banner' : undefined} className="trail-pilot-next-action text-[12.5px] font-medium">
      {t(state === 'saved' ? 'research.next.thesisSaved' : 'thesis.editor.saving')}
    </div>
  );
  return <>
    {state === 'failed' && <p role="alert" className="text-xs text-destructive">{t('research.saveThesisFailed')}</p>}
    <NextAction testId="research-next-action" primaryLabel={t('research.next.saveThesis')} onPrimary={() => void save()}
      secondaryLabel={t('research.next.viewThesis')} onSecondary={onView} hint={t('research.next.saveThesisHint')} />
  </>;
};

/** V9: first-time research start — "What are you researching?" with a primary action. */
const SymbolEntry: React.FC<{
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  error: string | null;
}> = ({ value, onChange, onSubmit, error }) => {
  const { t } = useTranslation();
  return (
    <div data-testid="research-symbol-entry" className="mx-auto mt-6 w-full max-w-md rounded-[12px] border border-border bg-surface p-5">
      <h3 className="text-[15px] font-semibold text-foreground">{t('research.symbolEntry.title')}</h3>
      <p className="mt-0.5 text-[12px] text-foreground/54">{t('research.symbolEntry.hint')}</p>
      <div className="mt-3 flex gap-2">
        <input
          data-testid="research-symbol-input"
          value={value}
          onChange={(event) => {
            onChange(event.target.value.toUpperCase());
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onSubmit();
          }}
          placeholder={t('research.symbolEntry.placeholder')}
          aria-label={t('research.symbolEntry.placeholder')}
          className="h-9 w-full min-w-0 flex-1 rounded-[9px] border border-input bg-background px-3 text-[13px] text-foreground placeholder:text-foreground/38 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          type="button"
          onClick={onSubmit}
          data-testid="research-symbol-submit"
          className="mac-primary-button flex h-9 shrink-0 items-center gap-1.5 rounded-[9px] px-3.5 text-[13px] font-semibold transition-smooth active:scale-[0.985]"
        >
          <Search className="h-3.5 w-3.5" strokeWidth={1.8} />
          {t('research.symbolEntry.start')}
        </button>
      </div>
      {error && <p className="mt-1.5 text-[12px] text-destructive">{error}</p>}
    </div>
  );
};

const RunProgressCard: React.FC<{ run: ResearchRunSummary }> = ({ run }) => {
  const { t } = useTranslation();
  const planned = run.plannedCapabilities.length;
  const settled = new Set([...run.completedCapabilities, ...run.failedCapabilities]);
  const checked = run.plannedCapabilities.filter((id) => settled.has(id)).length;
  const failed = run.failedCapabilities.length;
  const showProgress = run.status === 'fetching' && planned > 0;
  const detail = t('research.capabilitiesCount', { done: checked, planned }) +
    (failed > 0 ? ' ' + t('research.failedCount', { failed }) : '');
  return (
    <div className="trail-pilot-progress mb-3">
      <div className="flex items-center justify-between">
        <span role="status" className="text-[12.5px] font-semibold text-foreground">
          {t(`research.runStatus.${run.status}`)}
        </span>
        {planned > 0 && (run.status === 'fetching' || run.status === 'synthesizing') && (
          <span className="tnum text-[11px] text-text-muted">{detail}</span>
        )}
      </div>
      {showProgress && (
        <div role="progressbar" aria-label={t('research.dataProgress')} aria-valuemin={0}
          aria-valuemax={planned} aria-valuenow={checked} aria-valuetext={detail}
          className="trail-pilot-progress-bar mt-2">
          <div style={{ transform: `scaleX(${checked / planned})` }} />
        </div>
      )}
      {planned > 0 && <SemanticStageList run={run} />}
    </div>
  );
};

type ResearchStageKey = 'market' | 'financials' | 'valuation' | 'events' | 'synthesis';
type ResearchStageState = 'pending' | 'active' | 'done' | 'failed';

const RESEARCH_STAGES: ReadonlyArray<{ key: ResearchStageKey }> = [
  { key: 'market' },
  { key: 'financials' },
  { key: 'valuation' },
  { key: 'events' },
  { key: 'synthesis' },
];

function stageForCapability(capabilityId: string): ResearchStageKey {
  if (capabilityId.startsWith('market.')) return 'market';
  if (capabilityId === 'company.valuation') return 'valuation';
  if (capabilityId.startsWith('company.')) return 'financials';
  if (capabilityId.startsWith('research.')) return 'events';
  return 'financials';
}

const SemanticStageList: React.FC<{ run: ResearchRunSummary }> = ({ run }) => {
  const { t } = useTranslation();
  const stateFor = (stage: ResearchStageKey, capabilities: string[]): ResearchStageState => {
    if (stage === 'synthesis' && run.status === 'synthesizing') return 'active';
    if (capabilities.length > 0 && capabilities.every((capabilityId) => run.completedCapabilities.includes(capabilityId))) {
      return 'done';
    }
    if (capabilities.some((capabilityId) => run.failedCapabilities.includes(capabilityId))) {
      return 'failed';
    }
    return 'pending';
  };

  return (
    <ul className="trail-pilot-stage-list" aria-label={t('research.stages.label')}>
      {RESEARCH_STAGES.map((stage) => {
        const capabilities = run.plannedCapabilities.filter((id) => stageForCapability(id) === stage.key);
        if (stage.key !== 'synthesis' && capabilities.length === 0) return null;
        const state = stateFor(stage.key, capabilities);
        const marker = state === 'done' ? '✓' : state === 'failed' ? '!' : state === 'active' ? '•' : '·';
        return (
          <li key={stage.key} className={'trail-pilot-stage trail-pilot-stage--' + state}>
            <span className="trail-pilot-stage-marker" aria-hidden="true">{marker}</span>
            <span>{t('research.stages.' + stage.key)}</span>
            <span className="sr-only">{t('research.stageState.' + state)}</span>
          </li>
        );
      })}
    </ul>
  );
};

const RunHistory: React.FC<{
  runs: ResearchRunSummary[];
  onSelect: (reportId: string) => void;
}> = ({ runs, onSelect }) => {
  const { t } = useTranslation();
  if (runs.length === 0) return <EmptyState />;
  return (
    <div className="flex flex-col gap-1.5">
      {runs.map((run) => (
        <button
          key={run.id}
          disabled={!run.reportId}
          onClick={() => {
            if (run.reportId) onSelect(run.reportId);
          }}
          className="mac-list-row flex w-full items-center justify-between rounded-[8px] px-3 py-2 text-left"
        >
          <span className="text-[12.5px] font-semibold text-foreground">{run.symbol}</span>
          <span className="tnum text-[11px] text-text-muted">
            {t(`research.runStatus.${run.status}`)}
            {run.finishedAt ? ` · ${new Date(run.finishedAt).toLocaleTimeString()}` : ''}
          </span>
        </button>
      ))}
    </div>
  );
};

const EmptyState: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="py-10 text-center text-[12px] text-text-muted">
      {t('research.empty')}
    </div>
  );
};
