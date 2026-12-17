import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight, BookOpen, ChevronRight, CircleCheck, CircleX, ClipboardCheck, FlaskConical, Info, LockKeyhole, RotateCw,
  Search, SlidersHorizontal, Sparkles,
} from 'lucide-react';
import type { DrillSet, MethodReplay, MethodVersion } from '@finagent/core';
import { desktopPageAtom } from '../../atoms/workspaceAtoms';
import { useFinagentClient } from '../../client';
import { LabComparison, labReview } from '../evolution/Details';
import { selectedMethodAtom } from './selection';
import { display, metrics, ratio, TrialDetails, type Detail } from './TrialDetails';

type Inspect = (detail: Detail) => void;
function Readiness({ report, inspect }: { report?: MethodReplay; inspect: Inspect }) {
  const { t } = useTranslation();
  const priority = (row: MethodReplay['cases'][number]) =>
    Number(!!row.observations[2]?.issues.length || !!row.observations[2]?.risks.length);
  return <aside className="mt-side">
    <h2><ClipboardCheck size={18}/>{t('trial.checks')}</h2>
    <div><p><span className="lm-status">{t('trial.pending')}</span>　{t('trial.frozen')}</p>
      {report && <>
        <ul>{Object.entries(report.checks).map(([name, pass]) => <li key={name}>
          {pass ? <CircleCheck size={16} aria-label={t('trial.passed')}/> : <CircleX size={16} aria-label={t('trial.failed')}/>}
          <div><b>{t('trial.' + name)}</b>
            {name === 'gain' && <p>{display(report.metrics[1], 'recalled')} → {display(report.metrics[2], 'recalled')}</p>}
            {name === 'keep' && <p>{display(report.metrics[2], 'retained')}</p>}
            {name === 'expense' && <p>{display(report.metrics[1], 'p95')} → {display(report.metrics[2], 'p95')}</p>}
          </div></li>)}</ul>
        {Object.keys(report.errors).length > 0 && <section><h3>{t('trial.issues')}</h3>
          {Object.entries(report.errors).map(([key,n]) => <p key={key}>{t('trial.' + key)}　{n}</p>)}</section>}
        <h3><Search size={15}/>{t('trial.failures')}</h3>
        {[...report.cases].sort((a, b) => priority(b) - priority(a)).map(item => {
          const bad = [...item.observations].reverse().find(o => o.issues.length || o.risks.length);
          if (!bad) return null;
          return <button className="lm-box" key={item.id} data-testid={'trial-failure-' + item.id} onClick={() => inspect(item)}>
            <header><strong>{item.id} · {t('trial.' + bad.arm)}</strong>
              <span className="lm-status">{t('trial.' + (bad.risks[0] ?? (bad.issues.includes('block') ? 'block' : bad.issues[0])))}</span></header>
            <p>{item.question}</p><span className="td-link">{t('trial.answers')}<ChevronRight size={14}/></span>
          </button>;
        })}
      </>}
      <p className="mt-lock"><LockKeyhole size={15}/>{t('trial.closed')}</p>
    </div>
  </aside>;
}

function Comparison({ report, inspect }: { report: MethodReplay; inspect: Inspect }) {
  const { t } = useTranslation();
  const [, before, after] = report.metrics;
  const delta = after.recalled - before.recalled;
  const note = after.invalid ? t('trial.bad', { n: after.invalid }) :
    t(delta > 0 ? 'trial.summary' : delta < 0 ? 'trial.decline' : 'trial.flat',
      { delta: Math.abs(delta), kept: display(after, 'retained') });
  return <section data-testid="trial-report" data-id={report.id}>
    <div className="mt-summary"><Sparkles size={21} className="td-gem"/><span>{note}</span></div>
    <div className="mt-charts">
      {(['recalled', 'retained'] as const).map(key => <button key={key} className="lm-box"
        data-testid={'trial-chart-' + key} onClick={() => inspect(key)}>
        <header><h3>{t('trial.' + key)}</h3><strong>{display(after, key)}</strong></header>
        <p>{t(key === 'recalled' ? 'trial.required' : 'trial.anchors', { n: ratio(after, key)[1] })}</p>
        {report.metrics.map(m => {
          const [a,b] = ratio(m,key);
          const pct = b ? 100*a/b : 0;
          return <div className="mt-bar" key={m.arm} data-arm={m.arm}>
            <span>{t('trial.' + m.arm)}</span><i><i style={{ width: pct + '%' }}/></i>
            <b>{b ? pct.toFixed(1) + '%' : '—'}</b></div>;
        })}
      </button>)}
    </div>
    <header className="mt-heading"><h2>{t('trial.details')}</h2>
      <button className="td-link" data-testid="trial-cases" onClick={() => inspect(report.cases[0])}>
        {t('trial.cases')}<ArrowRight size={15}/></button></header>
    <div className="mt-table"><table><thead><tr>
      <th>{t('trial.metric')}</th>{report.metrics.map(m => <th key={m.arm}>{t('trial.' + m.arm)}</th>)}
    </tr></thead><tbody>{metrics.map(key => <tr key={key}>
      <th><button data-testid={'trial-metric-' + key} onClick={() => inspect(key)}>{t('trial.' + key)}<ChevronRight size={13}/></button></th>
      {report.metrics.map(m => <td key={m.arm}>{display(m, key)}</td>)}
    </tr>)}</tbody></table></div>
    <p>{t('trial.scope')}</p>
  </section>;
}

export function MethodTrial({ aside, toolbar }: { aside: HTMLElement | null; toolbar: HTMLElement | null }) {
  const { t } = useTranslation();
  const { research, evaluation } = useFinagentClient();
  const [selected, select] = useAtom(selectedMethodAtom);
  const [comparison] = useAtom(labReview);
  const go = useSetAtom(desktopPageAtom);
  const [group, setGroup] = useState<DrillSet | 'sealed'>('development');
  const [method, setMethod] = useState<MethodVersion>();
  const [report, setReport] = useState<MethodReplay>();
  const [detail, inspect] = useState<Detail>();
  const [state, setState] = useState<'loading' | 'running' | 'ready' | 'error'>('loading');
  const sequence = useRef(0);
  const busy = state === 'loading' || state === 'running';
  async function load(run = false) {
    const ticket = ++sequence.current;
    setState(run ? 'running' : 'loading');
    inspect(undefined);
    setReport(undefined);
    if (group === 'sealed') { setState('ready'); return; }
    try {
      const saved = await research?.methods?.({ action: 'list' });
      if (ticket !== sequence.current) return;
      if (!saved?.ok) throw Error();
      const active = saved.data.filter(r => ['draft', 'approved'].includes(r.state));
      const choice = selected ? active.find(r => r.id === selected) : comparison ? undefined : active[0];
      if (selected && !choice) throw Error();
      setMethod(choice);
      if (choice) {
        select(choice.id);
        const result = await evaluation?.methodTrial?.({ action: run ? 'run' : 'latest', methodId: choice.id, set: group });
        if (ticket !== sequence.current) return;
        if (!result?.ok || run && !result.data) throw Error();
        setReport(result.data ?? undefined);
      }
      setState('ready');
    } catch {
      if (ticket === sequence.current) { setMethod(undefined); setState('error'); }
    }
  }
  useEffect(() => {
    void load();
    return () => { ++sequence.current; };
  }, [group]);
  const controls = <div className="td-run-toolbar">
    <button className="td-primary" data-testid="trial-rollout" disabled={busy} onClick={() => go('rollout')}>
      <ClipboardCheck size={15}/>{t('navigation.rollout')}</button>
    <button data-testid="trial-lab" disabled={busy} onClick={() => go('lab')}><FlaskConical size={15}/>{t('navigation.lab')}</button>
    <button data-testid="trial-library" onClick={() => go('methods')}><BookOpen size={15}/>{t('trial.library')}</button>
    {method && group !== 'sealed' && <button className="td-outline" data-testid="trial-run" disabled={busy}
      onClick={() => void load(true)}><RotateCw size={15}/>{t(report ? 'trial.rerun' : 'trial.run', { set: t('trial.' + group) })}</button>}
  </div>;
  const panel = <Readiness report={report} inspect={inspect}/>;
  return <div className="mt-drill" data-testid="method-trial" data-state={state}>
    {comparison && <LabComparison/>}
    {toolbar ? createPortal(controls, toolbar) : controls}
    <header><h1>{t(method?.recipe.target === 'revenue' ? 'trial.revenue' : 'trial.title')}</h1>
      <span className="lm-status">{t('trial.tag')}</span></header>
    <div className="mt-meta">
      {method && <button className="td-link" title={t('trial.change')} onClick={() => go('methods')}>
        {t('trial.candidate')} v{method.version} · {t('learning.' + (method.recipe.target === 'revenue' ? 'revenueTitle' : method.recipe.trigger))}</button>}
      {report && <><span>{t('trial.count', { n: report.cases.length })}</span>
        <button data-testid="trial-settings" onClick={() => inspect('configuration')}>
          <SlidersHorizontal size={15}/>{t('trial.configuration')}</button></>}
    </div>
    <nav className="lm-tabs">{(['development', 'regression', 'sealed'] as const).map(set =>
      <button key={set} data-testid={'trial-' + set} disabled={busy} aria-pressed={group === set}
        onClick={() => { if (group !== set) { setReport(undefined); setGroup(set); } }}>
        {set === 'sealed' && <LockKeyhole size={14}/>}{t('trial.' + set)}</button>)}
      <span className="td-flex"/>
      {report && <button data-testid="trial-definitions" onClick={() => inspect('rules')}><Info size={15}/>{t('trial.rules')}</button>}
    </nav>
    {group === 'sealed' ? <section className="lm-box" data-testid="trial-locked"><LockKeyhole size={22}/><p>{t('trial.closed')}</p></section>
      : report ? <Comparison report={report} inspect={inspect}/> :
        <section className="lm-box mt-intro" role="status">
          <h2>{t('trial.' + (state === 'error' ? 'error' : busy ? state === 'running' ? 'running' : 'load' : method ? 'fixed' : 'empty'))}</h2>
          {!busy && method && <><p>{t('trial.ready')}</p><p>{t('trial.policy')}</p><p>{t('trial.isolation')}</p></>}
          {!busy && <button className="td-primary" onClick={() => method ? void load(true) : go('methods')}>
            {method ? t('trial.run', { set: t('trial.' + group) }) : t('trial.choose')}<ArrowRight size={15}/></button>}
        </section>}
    {aside ? createPortal(panel, aside) : panel}
    {report && detail && <TrialDetails report={report} detail={detail} close={() => inspect(undefined)}/>}
  </div>;
}
