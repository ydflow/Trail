import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ClipboardCheck, FlaskConical, GitBranch, History, Info, PauseCircle, Undo2 } from 'lucide-react';
import type { ReleaseControl, ReleaseInput, ReleaseVersion, ReleaseView } from '@finagent/core';
import { desktopPageAtom } from '../../atoms/workspaceAtoms';
import { useFinagentClient } from '../../client';
import { nomination } from '../evolution/Details';
import { Dialog } from '../primitives/Dialog';
import { selectedMethodAtom } from './selection';
import { Application, Evidence, Identity, Milestones } from './ReleaseEvidence';

const next: Partial<Record<ReleaseVersion['stage'],ReleaseControl>> = {
  qualified:'freeze', frozen:'open', verified:'submit', paused:'resume',
};
export function MethodRelease({aside,toolbar}:{aside:HTMLElement|null; toolbar:HTMLElement|null}) {
  const {t,i18n} = useTranslation();
  const {evaluation} = useFinagentClient();
  const go = useSetAtom(desktopPageAtom);
  const methodId = useAtomValue(selectedMethodAtom);
  const [lab,clear] = useAtom(nomination);
  const [view,show] = useState<ReleaseView>();
  const [busy,lock] = useState(true);
  const [error,fail] = useState(false);
  const [tab,choose] = useState('usage');
  const [pick,select] = useState('');
  const [recent,filter] = useState(false);
  const [sample,change] = useState(0);
  const [pause,stop] = useState(false);
  const [pending,confirm] = useState<ReleaseInput>();
  const [report,open] = useState<ReleaseView['report']>();
  const [history,toggle] = useState(false);
  const sequence = useRef(0);
  const current = view?.versions[0];
  const v = view?.versions.find(r => r.id === pick) ?? current;
  const fresh = !current || ['blocked','rolledBack','rejected'].includes(current.stage);
  const exhausted = (view?.versions.filter(r => r.cohort).length ?? 0) >= 2;
  const revision = view?.revision ?? 0;
  const tasks = view?.tasks ?? [];
  const issued = tasks.filter(task => task.pin && task.pin === v?.freeze).length;
  const control = v && next[v.stage];
  async function send(input:ReleaseInput) {
    const ticket = ++sequence.current;
    lock(true); fail(false); confirm(undefined);
    try {
      const res = await evaluation?.rollout?.(input);
      if (ticket !== sequence.current) return;
      if (!res?.ok) throw Error();
      const {report:body,...state} = res.data;
      show(state);
      if (body) { open(body); return; }
      const first = state.versions[0];
      if (input.action !== 'feedback') {
        select('');
        choose(!first || first.approval ? 'usage':'evidence');
      }
      if (input.action === 'nominate') clear(null);
      if (input.action === 'apply') stop(false);
    } catch {
      if (ticket === sequence.current) { fail(true); show(undefined); }
    } finally { if (ticket === sequence.current) lock(false); }
  }
  useEffect(() => { void send({action:'load'}); return () => {++sequence.current;}; }, [evaluation]);
  const act = (action:ReleaseControl|'approve'|'reject') => {
    if (!v || v !== current) return;
    const base = {id:v.id,revision};
    if (action === 'approve' || action === 'reject') confirm({...base,action,token:v.token!});
    else if (action === 'rollback' || action === 'open') confirm({...base,action});
    else void send({...base,action});
  };
  const controls = <div className="td-run-toolbar">
    <span className="lm-status">{t('rollout.tag')}</span>
    <button data-testid="release-lab" onClick={() => go('lab')}><FlaskConical size={16}/>{t('navigation.lab')}</button>
    <button data-testid="release-trial" onClick={() => go('methodTrial')}><ClipboardCheck size={16}/>{t('navigation.methodTrial')}</button>
    <button data-testid="release-history" onClick={() => toggle(true)}><History size={16}/>{t('learning.history')}</button>
    {v === current && current?.stage === 'active' && <button className="td-outline" disabled={busy}
      data-testid="release-pause" onClick={() => act('pause')}><PauseCircle size={16}/>{t('rollout.pause')}</button>}
  </div>;
  const inspect = (r:ReleaseVersion) => {select(r.id);choose('details');toggle(false);};
  const side = <section className="mr-side">
    <h2><GitBranch size={18}/>{t('rollout.history')}</h2>
    {view?.versions.map(row => <article key={row.id} data-selected={v?.id === row.id}>
      <header><b>v{row.version}</b><span className="lm-status" data-stage={row.stage}>{t('rollout.'+row.stage)}</span>
        <div className="td-flex"/><small>{new Date(row.createdAt).toLocaleDateString(i18n.language)}</small></header>
      <strong>{t(row.recipe.target === 'revenue' ? 'learning.revenueTitle':'rollout.title')}</strong>
      <p>{t('rollout.'+row.source)} · {row.sourceId.slice(-8)} · {row.id.slice(0,10)}</p>
      <button className="td-link" data-testid={'release-audit-'+row.version} onClick={() => inspect(row)}>{t('rollout.audit')}<ArrowRight size={15}/></button>
    </article>)}
    <article><b>{t('rollout.baseline')}</b><p>{t('rollout.original')}</p>
      {current && ['active','paused'].includes(current.stage) && <button disabled={busy} className="td-outline" data-testid="release-rollback"
        onClick={() => {toggle(false);select('');confirm({action:'rollback',id:current.id,revision});}}>
        <Undo2 size={15}/>{t('rollout.rollback')}</button>}</article>
    <section><header><Info size={16}/><b>{t('rollout.impact')}</b></header><p>{t('rollout.impactNote')}</p></section>
    <p>{t('rollout.hint')}</p>
  </section>;
  return <div className="lm mr" data-testid="release" data-version={v?.version}
    data-stage={busy?'running':error?'error':v?.stage??'empty'}>
    {toolbar ? createPortal(controls,toolbar) : controls}
    {busy && <p role="status">{t('rollout.working')}</p>}
    {error && <p role="alert">{t('rollout.error')} <button className="td-link" data-testid="release-retry" onClick={() => void send({action:'load'})}>{t('common.retry')}</button></p>}
    {view && <>
      <header className="mr-caption"><h1>{t(!v?'rollout.empty':v.recipe.target === 'revenue'?'learning.revenueTitle':'rollout.title')}</h1>
        {v && <span className="lm-status" data-stage={v.stage}>{t('rollout.'+v.stage)}</span>}</header>
      {v ? <><p>v{v.version}　·　{t('rollout.scope')}　·　{v.id.slice(0,12)}</p><Milestones v={v} count={issued}/></> :
        <section className="lm-box lm-rule"><h2>{t('rollout.start')}</h2><p>{t('rollout.hint')}</p></section>}
      {v !== current ? <button className="td-link" data-testid="release-latest" onClick={() => {select('');choose('usage');}}>
        {t('rollout.older')} · {t('lab.current')} v{current?.version}</button> :
        <div className="mr-actions">
          {fresh && <>
            {lab && <button disabled={busy} className="td-outline" data-testid="release-nominate"
              onClick={() => void send({action:'nominate',...lab,revision})}>{t('rollout.nominate')} · {lab.experiment.slice(0,8)}</button>}
            {methodId && <button disabled={busy} className="td-outline" data-testid="release-evaluate"
              onClick={() => void send({action:'evaluate',methodId,revision})}>{t('rollout.evaluate')} · {methodId.slice(0,8)}</button>}
            {exhausted ? <small>{t('rollout.exhausted')}</small> :
              <button className="td-primary" disabled={busy} data-testid="release-practice" onClick={() => void send({action:'practice',revision})}>
                <FlaskConical size={16}/>{t('rollout.practice')}</button>}
          </>}
          {control && <button className="td-primary" disabled={busy} data-testid={'release-'+control}
            onClick={() => act(control)}>{t('rollout.'+control)}<ArrowRight size={15}/></button>}
          {v?.stage === 'blocked' && <small>{t('rollout.sealed')}</small>}
          {v?.stage === 'submitted' && <>
            <button className="td-outline" disabled={busy} data-testid="release-reject" onClick={() => act('reject')}>{t('rollout.reject')}</button>
            <button className="td-primary" disabled={busy} data-testid="release-approve" onClick={() => act('approve')}>{t('rollout.approve')}</button>
          </>}
        </div>}
      {v && <>
        <nav className="lm-tabs">{['usage','details','evidence'].map(key => <button data-testid={'release-tab-'+key}
          key={key} aria-pressed={tab===key} onClick={() => choose(key)}>{t('rollout.'+key)}</button>)}
          <div className="td-flex"/>{tab === 'usage' && <select data-testid="release-filter" value={recent?'recent':'all'}
            aria-label={t('rollout.usage')} onChange={e => filter(e.target.value==='recent')}>
            <option value="all">{t('rollout.all')}</option><option value="recent">{t('rollout.recent')}</option></select>}
        </nav>
        {tab === 'details' ? <Identity v={v} view={view}/> : tab === 'evidence' ? <Evidence v={v}/> : <>
          {v === current && v.approval && <div className="mr-actions">
            <select data-testid="release-sample" aria-label={t('rollout.apply')} value={sample} disabled={busy} onChange={e => change(+e.target.value)}>
              {[0,1,2].map(i => <option value={i} key={i}>{t('rollout.sample'+i)}</option>)}</select>
            <label><input type="checkbox" disabled={busy} checked={pause} onChange={e => stop(e.target.checked)} data-testid="release-stop"/> {t('rollout.breakpoint')}</label>
            <button className="td-primary" data-testid="release-apply" disabled={busy}
              onClick={() => void send({action:'apply',id:v.id,pause,sample})}>{t('rollout.apply')}</button>
          </div>}
          {!tasks.length && <p>{t('rollout.waiting')}</p>}
          {tasks.filter(task => (v === current || task.version === v.version) && (!recent || Date.now()-task.at < 7*86400_000))
            .map(task => <Application key={task.id} task={task} busy={busy} send={send}/>)}
        </>}
      </>}
      {aside && !history ? createPortal(side,aside) : !history ? side : null}
    </>}
    {history && <Dialog open className="mt-modal" title={t('rollout.history')} onClose={() => toggle(false)}>{side}</Dialog>}
    {pending && v && <Dialog open title={t('rollout.'+pending.action)} className="mt-modal" onClose={() => confirm(undefined)}>
      <p>{t('rollout.confirmBody')}</p><p>{t(pending.action==='open'?'rollout.single':pending.action==='rollback'?'rollout.impactNote':'rollout.scope')}</p>
      <p className="mr-hash">v{v.version} · {v.freeze}</p>
      <nav><button className="td-outline" onClick={() => confirm(undefined)}>{t('learning.cancel')}</button>
        <button className="td-primary" data-testid="release-confirm" onClick={() => void send(pending)}>{t('rollout.confirm')}</button></nav>
    </Dialog>}
    {report && <Dialog open title={t('rollout.report')} className="mt-modal" onClose={() => open(undefined)}>
      <section data-testid="release-full"><h3>{report.symbol} · {report.id}</h3>
        <p className="mr-hash">{report.plan?.methodPin ?? t('rollout.baseline')}</p><p>{report.summary}</p>
        <pre className="mr-raw">{JSON.stringify(report,null,2)}</pre></section></Dialog>}
  </div>;
}
