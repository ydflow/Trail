import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { atom, useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  Activity, ArrowUpRight, Blocks, BookOpenText, ChevronRight, ClipboardCheck, Database, FlaskConical,
  Grid2X2, History, LockKeyhole, Pause, Play, Plus, RotateCw, ShieldCheck, SlidersHorizontal,
} from 'lucide-react';
import type { LabInput, LabView } from '@finagent/core';
import { desktopPageAtom } from '../../atoms/workspaceAtoms';
import { useFinagentClient } from '../../client';
import { selectedMethodAtom } from '../learning/selection';
import { Dialog } from '../primitives/Dialog';
import { Conditions, Details, labReview } from './Details';
import { Tuning } from './Tuning';
import { Combinations } from './Combinations';
import { bestMeasured, Overview } from './Overview';

// Remember a navigation key, never documents or answers. Every return rechecks access.
const positionAtom = atom<{ combinations: boolean; tuning?: boolean; methodId?: string; id: string; candidate?: string } | null>(null);

type Panel = 'log' | 'setup' | 'settings' | 'details';
export function Lab({ toolbar, history }: { toolbar?: HTMLElement | null; history: React.ReactNode }) {
  const { t, i18n } = useTranslation();
  const { evaluation } = useFinagentClient();
  const [method, selectMethod] = useAtom(selectedMethodAtom);
  const go = useSetAtom(desktopPageAtom);
  const review = useSetAtom(labReview);
  const [position, remember] = useAtom(positionAtom);
  const [combinations, tab] = useState(position?.methodId === (method ?? undefined) && !!position?.combinations);
  const [tuning, showTuning] = useState(combinations && !!position?.tuning);
  const [view, setView] = useState<LabView>();
  const [error, fail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pausing, pending] = useState(false);
  const [panel, open] = useState<Panel>();
  const [seed, seedInput] = useState('20261217');
  const [choice, select] = useState('');
  const session = useRef(0);
  const pause = useRef(false);
  const run = view?.run;
  const rows = run?.candidates ?? [];
  const total = rows.reduce((n,r) => n + r.traces.length, 0);
  const current = rows.find(c => c.id === choice && c.metrics) ?? rows.find(c => c.reason === 'selected') ?? bestMeasured(rows) ?? rows[0];
  const state = error ? 'error' : !view ? 'load' : busy ? (pausing ? 'stopping' : 'running') : run?.state ?? 'empty';
  const inspect = (id: string) => { select(id); open('details'); };
  const methodId = method ?? undefined;
  async function dispatch(input: LabInput) {
    const ticket = ++session.current;
    const drive = input.action !== 'load';
    open(undefined);
    fail(false);
    setBusy(drive);
    pending(false);
    pause.current = false;
    if (input.action === 'start' || !drive) { select(''); setView(undefined); }
    try {
      for (;;) {
        const res = await evaluation?.lab?.({ ...input, methodId, combinations });
        if (ticket !== session.current) return;
        if (!res?.ok) throw Error();
        setView(res.data);
        const r = res.data.run;
        if (r && input.action === 'load' && position?.id === r.id) select(position.candidate ?? '');
        if (r && (input.action === 'load' || input.action === 'start')) remember({ methodId, combinations, id: r.id });
        if (!drive || pause.current || r?.state !== 'paused') break;
        input = { action: 'advance', id: r.id, revision: r.revision };
      }
    } catch {
      if (ticket === session.current) { fail(true); setView(undefined); }
    } finally {
      if (ticket === session.current) { setBusy(false); pending(false); }
    }
  }
  useEffect(() => {
    void dispatch({ action: 'load', id: position?.methodId === methodId && position?.combinations === combinations ? position?.id : undefined });
    return () => { ++session.current; };
  }, [method, evaluation, combinations]);

  const navigate = (search: boolean, tune = false) => {
    if (search !== combinations) { select(''); setView(undefined); tab(search); }
    showTuning(tune);
  };
  const compare = () => {
    if (run) remember({ id: run.id, methodId, combinations, tuning, candidate: current?.id });
    review(run && current ? { id: run.id, methodId, combinations, candidate: current.id } : null);
    go('methodTrial');
  };
  const actions = <div className="td-run-toolbar el-tools">
    {view && <span><Database size={15}/>{t('lab.dev', { n: view.manifest.size })}</span>}
    <span><LockKeyhole size={15}/>{t('lab.sealed')}</span>
    <button className="td-primary" data-testid="lab-compare" onClick={compare}>
      <ClipboardCheck size={15}/>{t('lab.compare')}<ChevronRight size={14}/></button>
  </div>;
  const controls = busy ? <button data-testid="lab-pause" className="td-primary" disabled={pausing}
    onClick={() => { pause.current = true; pending(true); }}><Pause size={15}/>{t('lab.pause')}</button>
    : run && run.state !== 'complete' ? <button data-testid="lab-continue" className="td-primary" onClick={() => {
      void dispatch({ action: run.state === 'failed' ? 'retry' : 'advance', id: run.id, revision: run.revision });
    }}><Play size={15}/>{t(run.state === 'failed' ? 'common.retry' : 'lab.resume')}</button>
    : <button data-testid="lab-new" className={run ? 'td-outline' : 'td-primary'} onClick={() => {
      seedInput(String(view?.manifest.seed)); open('setup');
    }}><Plus size={15}/>{t('lab.setup')}</button>;
  return <div className="el" data-testid="desktop-lab" data-mode={tuning ? 'tuning' : combinations ? 'combinations' : 'overview'} data-state={state} data-id={run?.id}>
    {toolbar ? createPortal(actions, toolbar) : actions}
    <nav className="lm-tabs el-tabs">
      <button aria-pressed={!combinations} data-testid="lab-overview" disabled={busy && combinations}
        onClick={() => navigate(false)}><Activity size={16}/>{t('lab.overview')}</button>
      <button aria-pressed={combinations && !tuning} data-testid="lab-combos" disabled={busy && !combinations}
        onClick={() => navigate(true)}><Blocks size={16}/>{t('navigation.labSearch')}</button>
      <button aria-pressed={tuning} disabled={busy} data-testid="lab-tune" onClick={() => navigate(true,true)}>
        <Grid2X2 size={16}/>{t('navigation.labTuning')}</button>
      <div className="td-flex"/><small>{t('lab.scope')}</small>
      {!tuning && current && <select data-testid="lab-candidate" value={current.id} onChange={e => {
        const id = e.target.value;
        const row = rows.find(r => r.id === id);
        if (!row?.metrics) inspect(id); else select(id);
      }} aria-label={t('trial.candidate')}>{rows.map(c =>
        <option key={c.id} value={c.id}>{c.id} · {t('lab.' + c.reason)}</option>)}</select>}
    </nav>
    <div className="el-body">
      {!view ? <section className="el-box" role="status"><p>{t('lab.' + state)}</p>
        {error && <div className="td-actions">
          <button className="td-outline" data-testid="lab-reload" onClick={() => void dispatch({ action: 'load' })}>{t('common.retry')}</button>
          {method && <button className="td-outline" data-testid="lab-builtin" onClick={() => selectMethod(null)}>{t('lab.new')}</button>}
        </div>}</section> : tuning ? <Tuning key={run?.id ?? 'new'} parent={view.run} methodId={methodId}
          selection={choice} select={select} back={() => navigate(false)} combos={() => navigate(true)}/> : <>
        <header className="el-title">
          <div><h2>{t(combinations ? 'lab.combos' : 'lab.title')}</h2>
            <p>{run ? <>{combinations ? t('lab.experiment') : run.id.slice(0,8)}　/　{state !== 'complete' && t('lab.' + state) + ' · '}{t('lab.progress', { n: total })} · {t('lab.seed')} {run.manifest.seed}</>
              : t(combinations ? 'lab.desc' : 'lab.subtitle')}</p></div>
          {combinations ?
            <button className="td-outline" data-testid="combo-tune" disabled={busy}
              onClick={() => navigate(true,true)}><Grid2X2 size={15}/>{t('tuning.open')}</button>
            : <button className="td-link" data-testid="lab-limits" onClick={() => open('settings')}>
              <SlidersHorizontal size={15}/>{t('lab.settings')}</button>}
          {combinations ? <button className="td-link" data-testid="combo-conditions" onClick={() => open('settings')}>
            <SlidersHorizontal size={15}/>{t('lab.settings')}</button> :
            <button className="td-outline" data-testid="lab-origin" onClick={() => go('methods')}><BookOpenText size={16}/>{t('lab.origin')}</button>}
          <button className="td-outline" data-testid="lab-history" onClick={() => open('log')}><History size={16}/>{t('lab.log')}</button>
          {controls}
        </header>
        {run && (current?.metrics || run.state === 'complete') ? combinations ?
          <Combinations run={run} current={current} select={select} inspect={inspect}/> :
          <Overview run={run} current={current} inspect={inspect}/> :
          <section className="el-box el-intro">
            <FlaskConical size={30}/><h2>{t(run ? 'lab.waiting' : combinations ? 'lab.four' : 'lab.empty')}</h2>
            <p>{t(combinations ? 'lab.plan' : 'lab.intro')}</p>
            <strong>{method ? 'v'+view.manifest.revision : t('lab.builtin')} · {t('learning.trigger_' + view.source.trigger)}</strong>
            <p>{t('learning.target_' + view.source.target)}</p>
            <button className="td-link" data-testid="lab-settings" onClick={() => open('settings')}>
              <SlidersHorizontal size={15}/>{t('lab.settings')}</button>
          </section>}
        {!combinations && <div className="el-cards">
          <button className="el-box" data-testid="lab-search" disabled={busy} onClick={() => tab(true)}>
            <header><Blocks/>{t('navigation.labSearch')}<ArrowUpRight/></header>
            <p>{t('lab.desc')}</p><span>{t('lab.openSearch')}<ChevronRight/></span></button>
          <button className="el-box" data-testid="lab-parameters" disabled={busy} onClick={() => navigate(true,true)}>
            <header><Grid2X2/>{t('navigation.labTuning')}<ArrowUpRight/></header>
            <p>{t('lab.tune')}</p><span>{t('tuning.open')}<ChevronRight/></span></button>
          <button className="el-box" data-testid="lab-holdout" onClick={compare}>
            <header><ClipboardCheck/>{t('navigation.labHoldout')}<ArrowUpRight/></header>
            <p>{t('lab.closed')}</p><span>{t('lab.compare')}<ChevronRight/></span></button>
        </div>}
        <footer><ShieldCheck size={15}/>{t('lab.offline')}<div className="td-flex"/>
          {run && new Date(run.createdAt).toLocaleString(i18n.language)}　{t('trial.tag')}</footer>
        {panel === 'details' && run && <Details run={run} questions={view.questions} initial={choice} close={() => open(undefined)}/>}
        {panel && panel !== 'details' && <Dialog open title={t('lab.' + panel)} className="mt-modal el-modal" onClose={() => open(undefined)}>
          {panel === 'log' ? <>
            <h3>{t('lab.versions')}</h3>
            {view.history.map(h => <button key={h.id} className="el-record td-outline" data-testid="lab-record"
              disabled={busy} onClick={() => void dispatch({ action: 'load', id: h.id })}>
              {h.id.slice(0,8)} · {new Date(h.createdAt).toLocaleString(i18n.language)} · {t('lab.seed')} {h.seed}
              {run?.id === h.id && ' · ' + t('lab.current')}</button>)}
            {run && <button className="td-primary" data-testid="lab-rerun" disabled={busy}
              onClick={() => void dispatch({ action: 'start', seed: run.manifest.seed })}><RotateCw size={15}/>{t('lab.rerun')}</button>}
            {history}
          </> : <>
            <Conditions view={view} setup={panel === 'setup'}/>
            {panel === 'setup' && <form onSubmit={e => { e.preventDefault(); void dispatch({ action: 'start', seed: Number(seed) }); }}>
              <label>{t('lab.seed')} <input required type="number" min={0} max={4294967295} value={seed} data-testid="lab-seed"
                onChange={e => seedInput(e.target.value)}/></label>
              <button className="td-primary" data-testid="lab-start"><Play size={15}/>{t(combinations ? 'lab.launch' : 'lab.start')}</button>
            </form>}
          </>}
        </Dialog>}
      </>}
    </div>
  </div>;
}
