import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Cloud, Download, HardDrive, ScanSearch } from 'lucide-react';
import { decisionLabel, decisionPresets, type DecisionCommand, type DecisionConfig, type DecisionStatus } from '@finagent/core';
import { useFinagentClient } from '../../client';

export function DecisionSettings() {
  const { t } = useTranslation();
  const api = useFinagentClient().filings?.decisions;
  const [state, show] = useState<DecisionStatus>();
  const [busy, wait] = useState('');
  const [problem, fail] = useState(false);
  const [message, notify] = useState('');
  const [editor, edit] = useState<DecisionConfig>();
  const [manual, setManual] = useState(false);
  const [secret, setSecret] = useState('');
  const [confirm, ask] = useState(false);
  const installing = busy === 'install' || state?.local === 'downloading' || state?.local === 'checking';

  useEffect(() => {
    if (!api || (state && !installing)) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await api!({ action: 'status' });
        if (!active) return;
        if (result.ok) { show(result.data); if (installing) timer = setTimeout(poll, 450); }
        else fail(true);
      } catch { if (active) fail(true); }
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [api, !!state, installing]);

  if (!api) return null;
  const preset = decisionPresets.find(p => p.id === editor?.provider);
  const saved = state?.routes.find(r => r.provider === editor?.provider);
  const local = state?.local;
  const ready = local === 'ready' || local === 'manual';
  const blocked = !!busy || installing;
  const clear = () => { fail(false); notify(''); ask(false); };
  function open(id: string) {
    clear(); setSecret('');
    const p = decisionPresets.find(p => p.id === id)!;
    const existing = state?.routes.find(r => r.provider === id);
    setManual(!p.models.length || (!!existing && !p.models.includes(existing.model)));
    edit({ provider: id, protocol: existing?.protocol ?? p.protocol, endpoint: existing?.endpoint ?? p.endpoint,
      model: existing?.model ?? p.models[0] ?? '' });
  }
  async function run(command: DecisionCommand) {
    if (!api || (blocked && command.action !== 'cancel')) return;
    clear();
    if (command.action !== 'cancel') wait(command.action);
    try {
      const result = await api(command);
      if (!result.ok) { fail(true); return; }
      if (command.action === 'cancel') return;
      show(result.data);
      if (command.action === 'test' || command.action === 'testLocal') notify(t('lookup.dmConnected'));
      if (command.action === 'save' || command.action === 'remove') { edit(undefined); setSecret(''); }
      if (command.action === 'save' || command.action === 'select' ||
          (command.action === 'install' && result.data.local === 'ready')) notify(t('lookup.dmSaved'));
    } catch { fail(true); }
    finally { if (command.action !== 'cancel') wait(''); }
  }
  const reuse = saved && saved.endpoint === editor?.endpoint && saved.protocol === editor.protocol;
  const canSave = editor && editor.model.trim() && editor.endpoint.trim() && (reuse || secret.trim()) && state?.secure;
  return <section className="ms-card dm-panel" data-testid="decision-settings">
    <div className="ms-flex">
      <ScanSearch size={18} /><h2>{t('lookup.dmTitle')}</h2>
      {state && <select data-testid="decision-default" className="ms-end" aria-label={t('lookup.dmDefault')}
        disabled={blocked} value={state.preferred} onChange={e => void run({ action: 'select', provider: e.target.value })}>
        <option value="keyword">{t('lookup.keyword')}</option>
        {ready && <option value="local">{t('lookup.local')}</option>}
        {state.routes.map(r => <option key={r.provider} value={r.provider}>{decisionLabel(r)}</option>)}
      </select>}
    </div>
    <small>{t('lookup.dmHelp')}</small>
    {state && <div className="dm-line ms-flex">
      <HardDrive size={17} />
      <div className="dm-copy"><strong>MiniLM</strong> · {t('lookup.dmDevice')}
        <small>{installing ? local === 'checking' ? t('lookup.dmChecking') : t('lookup.dmProgress', { percent: state.percent })
          : ready ? t(local === 'manual' ? 'lookup.dmManual' : 'lookup.dmReady') : t('lookup.dmDownloadHint')}</small>
        {installing && <progress aria-label={t('lookup.dmInstall')} max={100} value={state.percent} />}
      </div>
      {installing ? <button onClick={() => void run({ action: 'cancel' })}>{t('lookup.dmCancel')}</button>
        : ready ? <button disabled={blocked} data-testid="decision-local-test"
          onClick={() => void run({ action: 'testLocal' })}>{t('lookup.dmTestLocal')}</button>
        : <button disabled={blocked} data-testid="decision-install" onClick={() => void run({ action: 'install' })}>
          <Download />{t('lookup.dmInstall')}</button>}
    </div>}
    {state && <div className="dm-line ms-flex">
      <Cloud size={17} />
      <div className="dm-copy"><strong>{t('lookup.dmCloud')}</strong>
        <small>{t(state.secure ? 'lookup.dmProviders' : 'lookup.dmInsecure')}</small>
      </div>
      {!editor && <button data-testid="decision-cloud" disabled={!state.secure || blocked}
        onClick={() => open(state.routes.find(r => r.provider === state.preferred)?.provider ?? state.routes[0]?.provider ?? 'zleap')}>
        {t('lookup.dmManage')}</button>}
    </div>}
    {editor && preset && <fieldset className="dm-form" disabled={blocked}>
      <label>{t('lookup.dmProvider')}
        <select data-testid="decision-provider" value={editor.provider} onChange={e => open(e.target.value)}>
          {decisionPresets.map(p => <option value={p.id} key={p.id}>
            {p.id === 'custom' ? t('lookup.dmCustom') : p.id === 'dtmaas' ? t('lookup.dmAnt') : p.label + ' · ' + p.models[0]}
            {state?.routes.some(r => r.provider === p.id) && ' ✓'}
          </option>)}
        </select>
      </label>
      <label>{t('lookup.dmModel')}
        {preset.models.length > 0 && <select data-testid="decision-model" value={manual ? '' : editor.model}
          onChange={e => { clear(); setManual(!e.target.value); edit({ ...editor, model: e.target.value }); }}>
          {preset.models.map(m => <option key={m} value={m}>{m}</option>)}
          <option value="">{t('lookup.dmManualId')}</option>
        </select>}
        {manual && <input data-testid="decision-model-id" value={editor.model} maxLength={96} aria-label={t('lookup.dmManualId')}
          onChange={e => { clear(); edit({ ...editor, model: e.target.value }); }} />}
      </label>
      <small className="dm-wide">{t(editor.protocol === 'systemone' || editor.protocol === 'decisions'
        ? 'lookup.dmJudgment' : 'lookup.dmRerank')}</small>
      {editor.provider === 'custom' && <label className="dm-wide">{t('lookup.dmProtocol')}
        <select value={editor.protocol} onChange={e => {
          clear(); setSecret(''); edit({ ...editor, protocol: e.target.value as DecisionConfig['protocol'] });
        }}>
          <option value="systemone">Jev / Zev-1 · SystemOne</option>
          <option value="decisions">OpenAI Decisions</option>
          <option value="rerank">Cohere / Jina · Rerank</option>
          <option value="voyage">Voyage · Rerank</option>
          <option value="dashscope">DashScope · Rerank</option>
        </select>
      </label>}
      <label className="dm-wide">{t('lookup.dmEndpoint')}
        <input data-testid="decision-endpoint" type="url" readOnly={!!preset.endpoint} value={editor.endpoint}
          placeholder={editor.provider === 'aliyun'
            ? 'https://<workspace>.cn-beijing.maas.aliyuncs.com/api/v1/services/rerank/text-rerank/text-rerank'
            : 'https://example.com/v1/' + editor.protocol}
          onChange={e => { clear(); setSecret(''); edit({ ...editor, endpoint: e.target.value.trim() }); }} />
      </label>
      <label className="dm-wide">API Key
        <input data-testid="decision-key" type="password" value={secret} autoComplete="new-password" maxLength={2048}
          placeholder={reuse ? t('lookup.dmReuse') : t('lookup.dmKey')}
          onChange={e => { clear(); setSecret(e.target.value.trim()); }} />
      </label>
      <small className="dm-wide">{t('lookup.dmTestHint')}</small>
      <div className="ms-flex dm-wide">
        {saved && <button className="ms-link" onClick={() => confirm
          ? void run({ action: 'remove', provider: editor.provider }) : ask(true)}>
          {t(confirm ? 'lookup.dmConfirm' : 'lookup.dmRemove')}</button>}
        <button className="ms-link ms-end" onClick={() => { clear(); setSecret(''); edit(undefined); }}>{t('lookup.dmCancel')}</button>
        <button data-testid="decision-test" disabled={!canSave} onClick={() => void run({ action: 'test', config: editor, key: secret })}>
          {t(busy === 'test' ? 'lookup.dmTesting' : 'lookup.dmTest')}</button>
        <button className="ms-primary" data-testid="decision-save" disabled={!canSave}
          onClick={() => void run({ action: 'save', config: editor, key: secret })}>{t('lookup.dmSave')}</button>
      </div>
    </fieldset>}
    {local === 'failed' && <small className="ms-bad" role="alert">{t('lookup.dmDownloadFailed')}</small>}
    {problem && <small className="ms-bad" role="alert">{t('lookup.dmError')}</small>}
    {message && <small className="ms-ok" role="status">{message}</small>}
  </section>;
}
