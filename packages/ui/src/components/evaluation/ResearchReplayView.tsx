import React, { useState } from 'react';
import { CircleCheck, ClipboardCheck, Info, Play, RotateCw, Sparkle, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ResearchReplay, ResearchReplayRun } from '@finagent/core';
import { useFinagentClient } from '../../client';

function citations(run: ResearchReplayRun) {
  return new Set(run.report?.sections.flatMap(section => section.evidence.map(ref => ref.runId)));
}

export function ResearchReplayView() {
  const { t } = useTranslation();
  const { evaluation } = useFinagentClient();
  const [data, setData] = useState<ResearchReplay>();
  const [selected, select] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function replay() {
    setBusy(true);
    setFailed(false);
    setData(undefined);
    try {
      const result = await evaluation?.runResearchReplay?.();
      if (!result?.ok) throw new Error();
      select(0);
      setData(result.data);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const active = data?.runs[selected];
  const measures = [
    { title: t('evaluation.replayCalls'), ratio: (item: ResearchReplayRun) => item.calls.length / (data?.budget.toolCalls || 1) },
    { title: t('evaluation.metrics.tool_recall'), ratio: (item: ResearchReplayRun) => item.scores.find(s => s.metric === 'tool_recall')?.score },
  ];

  return <div className="td-replay">
    <section>
      <div className="td-row">
        <span className="td-badge">{t('evaluation.replaySample')}</span>
        <button className="td-primary" data-testid="run-replay" onClick={replay} disabled={busy}>
          {data ? <RotateCw size={16} /> : <Play size={16} />}
          {t(data ? 'evaluation.replayAgain' : 'evaluation.replayRun')}
        </button>
      </div>
      <h2>{data?.question ?? t('evaluation.replayIntro')}</h2>
      {failed && <p role="alert">{t('evaluation.replayError')}</p>}
      {data ? <div data-testid="replay-results" data-replay-id={data.id}>
        <p>{data.symbol}　·　{data.model}　·　{t('evaluation.replayBudget', {
          tools: data.budget.toolCalls, models: data.budget.modelCalls,
        })}</p>
        <div className="td-replay-note" role="status">
          {data.valid ? <Sparkle className="td-gem" /> : <TriangleAlert />}
          {t(data.valid ? 'evaluation.replaySuccess' : 'evaluation.replayExcluded')}
        </div>
        <div className="td-replay-bars">
          {measures.map(metric => <article key={metric.title} className="td-card">
            <h3>{metric.title}</h3>
            {data.runs.map((item, i) => {
              const ratio = metric.ratio(item);
              return <div className="td-row" key={item.runId} data-active={selected === i}>
                <span>{item.requested.strategyId}</span>
                <div><i style={{ width: Math.min(100, (ratio ?? 0) * 100) + '%' }} /></div>
                <b>{ratio == null ? '—' : (ratio * 100).toFixed(1) + '%'}</b>
              </div>;
            })}
          </article>)}
        </div>
        <h3>{t('evaluation.replayResults')}</h3>
        <div className="td-replay-table">
          <div>{['Requested', 'Effective', 'Actual', 'Evidence', 'Check'].map(key =>
            <span key={key}>{t('evaluation.replay' + key)}</span>)}</div>
          {data.runs.map((item, i) => <button key={item.runId} aria-pressed={selected === i}
            data-testid={'replay-' + item.requested.strategyId} onClick={() => select(i)}>
            <strong>{item.requested.strategyId}</strong>
            <span>{item.effective.strategyId ?? t('evaluation.replayMissing')}</span>
            <span>{item.calls.length} / {data.budget.toolCalls}</span>
            <span>{citations(item).size}</span>
            <span>{t(item.valid ? 'evaluation.replayOk' : 'evaluation.replayInvalid')}</span>
          </button>)}
        </div>
        <p className="td-actions"><Info size={16} />{t('evaluation.replayNotice')}</p>
        <p>{t('evaluation.replaySnapshot')} · {data.snapshotId} · {new Date(data.asOf).toISOString()}</p>
      </div> : <p role="status">{t(busy ? 'navigation.pending' : 'evaluation.replayScope')}</p>}
    </section>
    <aside data-testid="replay-detail" data-run-id={active?.runId} data-report-id={active?.report?.id}>
      <h3><ClipboardCheck size={19} />{t('evaluation.replaySelected')}</h3>
      {active ? <>
        <strong>{active.requested.strategyId} → {active.effective.strategyId ?? t('evaluation.replayMissing')}</strong>
        <p>{active.runId}</p>
        {active.reasons.map(reason => <p role="alert" key={reason}>{reason}</p>)}
        {active.calls.map((call, i) => {
          const record = active.report?.capabilityRuns.find(item => item.runId === call.id);
          const match = record?.capabilityId === call.capabilityId && record.status === 'success';
          return <div key={i} className="td-replay-call">
            {match ? <CircleCheck size={16} /> : <TriangleAlert size={16} />}
            <div>{call.capabilityId}<p>{record?.runId}</p></div>
          </div>;
        })}
        <details>
          <summary>{t('evaluation.replayRequested')} / {t('evaluation.replayEffective')}</summary>
          <p>{active.requested.capabilityIds.join(' · ')}</p>
          <p>{active.effective.capabilityIds.join(' · ')}</p>
        </details>
        {active.report && <article className="td-card" key={active.report.id}>
          <strong>{t('evaluation.replayDetails')}</strong>
          <p>{active.report.id}</p>
          {active.report.summary}
          {active.report.sections.map(section => <details key={section.key}>
            <summary>{section.title} · {section.evidence.length}</summary>
            <p>{section.summary}</p>
            {section.evidence.map((ref, i) => <p key={i}>{ref.claim} · {ref.runId}</p>)}
          </details>)}
        </article>}
      </> : <p>{t(busy ? 'navigation.pending' : 'evaluation.replayEmpty')}</p>}
    </aside>
  </div>;
}
