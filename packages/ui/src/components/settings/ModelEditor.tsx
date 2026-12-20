import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Boxes, Check, Eye, EyeOff, LoaderCircle, Play, Plus, RefreshCw, Search, SlidersHorizontal } from 'lucide-react';
import { modelApis, type CustomProviderModel, type ModelApi, type ModelChoice, type ProviderCheckResult,
  type ProviderDetails, type ProviderDraft } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { Dialog } from '../primitives/Dialog';
import { apiLabel, headerValues, matchModel, mergeCatalog, modelError, presets } from './modelSettings';

type Props = {
  initial?: ProviderDetails;
  preset?: number;
  hasKey?: boolean;
  current?: ModelChoice;
  close: () => void;
  saved: (name: string, id: string, tested: number) => void;
};
type Test = NonNullable<ProviderCheckResult['tests']>[number];

export function ModelEditor({ initial, preset, hasKey, current, close, saved }: Props) {
  const { t } = useTranslation(undefined, { keyPrefix: 'settings.model' });
  const { t: textFor } = useTranslation(undefined, { keyPrefix: 'settings.workspace' });
  const client = useFinagentClient();
  const template = preset == null ? undefined : presets[preset];
  const [name] = useState(() => initial?.name ?? 'trail-' + crypto.randomUUID().slice(0, 12));
  const [display, setDisplay] = useState(initial?.displayName ?? template?.[0] ?? '');
  const [url, setUrl] = useState(initial?.baseUrl ?? template?.[1] ?? '');
  const [mode, setMode] = useState(initial?.api ?? template?.[2] ?? 'auto');
  const [suggested, setSuggested] = useState<ModelApi>();
  const urlField = useRef<HTMLInputElement>(null);
  const keyField = useRef<HTMLInputElement>(null);
  const [key, setKey] = useState('');
  const canKeepKey = !!hasKey && !!initial && URL.canParse(url) && URL.canParse(initial.baseUrl)
    && new URL(url).origin === new URL(initial.baseUrl).origin;
  const [reveal, setReveal] = useState(false);
  const [headers, setHeaders] = useState('');
  const [resetHeaders, setResetHeaders] = useState(false);
  const [endpoints, setEndpoints] = useState(initial?.endpoints ?? {});
  const [catalog, setCatalog] = useState<CustomProviderModel[]>(initial?.models ?? []);
  const [excluded, setExcluded] = useState(0);
  const [ids, setIds] = useState(() => new Set(initial?.models.map(m => m.id)));
  const [defaultId, setDefault] = useState(current?.provider === name ? current.id : '');
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState(false);
  const [manual, setManual] = useState(false);
  const [text, setText] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [confirm, setConfirm] = useState<'detect' | 'test'>();
  const [tests, setTests] = useState<Test[]>([]);
  const [detected, setDetected] = useState<Test[]>([]);
  const stop = useRef(false);
  const picked = catalog.filter(m => ids.has(m.id));
  const visible = catalog.filter(m => (!only || ids.has(m.id)) && matchModel(query, m.id, m.name));
  const model = picked.find(m => m.id === focus) ?? picked[0];
  const effective = mode === 'auto' ? suggested ?? 'auto' : mode;
  const label = (api: ModelApi) => api === 'openai-completions' ? t('openai') : apiLabel[api];
  const message = (code: string) => t(modelError(code).split('.').at(-1)!) + (code.startsWith('MODEL_HTTP_') ? ' · HTTP ' + code.slice(11) : '');

  const reset = () => {
    setError(''); setInfo(''); setTests([]); setDetected([]); setSuggested(undefined); setConfirm(undefined);
  };
  const choose = (selection: Set<string>) => {
    setConfirm(undefined);
    if (!ids.size && selection.size && !initial && !current) setDefault([...selection][0]);
    else if (!selection.has(defaultId)) setDefault('');
    setIds(selection);
    if (!selection.size) setOnly(false);
  };
  const patch = (change: Partial<CustomProviderModel>) => {
    setCatalog(rows => rows.map(m => m === model ? { ...m, ...change } : m));
    setTests(rows => rows.filter(r => r.modelId !== model.id));
    setConfirm(undefined);
  };
  const add = () => {
    const list = text.split(/[,\n，]+/).map(s => s.trim()).filter(Boolean);
    if (!list.length) return;
    setCatalog(mergeCatalog(catalog, list.map(id => ({ id, name: id }))));
    choose(new Set([...ids, ...list]));
    setOnly(false); setQuery(''); setText(''); setManual(false); setError('');
  };
  const run = async (action: 'list' | 'test' | 'detect' | 'save') => {
    if (busy) return;
    setError(''); setInfo(''); setConfirm(undefined); stop.current = false;
    if (!URL.canParse(url)) {
      urlField.current?.focus();
      return setError(url.trim() ? t('invalidUrl') : textFor('urlRequired'));
    }
    if (!canKeepKey && !key.trim()) {
      keyField.current?.focus();
      return setError(t(hasKey ? 'newKey' : 'keyRequired'));
    }
    if (action === 'save' && current?.provider === name && !defaultId && !ids.has(current.id)) return setError(t('removeDefault'));
    setBusy(action);
    try {
      const draft: ProviderDraft = { name, baseUrl: url.trim(), api: effective, apiKey: key.trim() || undefined,
        headers: headerValues(headers, resetHeaders), endpoints };
      if (action === 'save') {
        const result = await client.llm.setCustomProvider({
          ...draft, create: !initial, displayName: display.trim() || new URL(url).hostname,
          models: picked, enabled: defaultId ? true : initial?.enabled, defaultId: defaultId || undefined,
        });
        if (!result.ok) return setError(message(result.error.code));
        saved(name, defaultId, tests.filter(row => row.ok && ids.has(row.modelId)).length);
      } else if (action === 'list') {
        const result = await client.llm.checkProvider({ ...draft, api: mode, action });
        if (!result.ok) {
          setError(message(result.error.code));
          if (modelError(result.error.code) === 'settings.model.noList') setManual(true);
          return;
        }
        const { models = [], api, baseUrl } = result.data;
        const chat = models.filter(m => !m.kind || m.kind === 'chat');
        setCatalog(mergeCatalog(picked, chat));
        setExcluded(models.length - chat.length);
        setSuggested(api);
        if (!endpoints[api]) setUrl(baseUrl);
        setQuery(''); setOnly(false); setManual(!chat.length);
        setInfo(!chat.length ? t('noList') : mode === 'auto' ? t('detected', { api: label(api) }) : t('modelsCount', { count: chat.length }));
      } else if (action === 'detect') {
        const result = await client.llm.checkProvider({ ...draft, action, modelId: defaultId || picked[0]?.id || catalog[0]?.id });
        if (!result.ok) return setError(message(result.error.code));
        const rows = result.data.tests ?? [];
        setDetected(rows);
        if (rows.some(r => r.ok)) {
          setMode(result.data.api); setTests([]);
          if (!endpoints[result.data.api]) setUrl(result.data.baseUrl);
        }
      } else {
        setTests([]);
        for (const [i, row] of picked.entries()) {
          if (stop.current) break;
          setBusy('test ' + (i + 1) + '/' + picked.length);
          const result = await client.llm.checkProvider({ ...draft, action, modelId: row.id, api: row.api ?? effective });
          if (!result.ok) return setError(message(result.error.code));
          setTests(previous => [...previous, ...(result.data.tests ?? [])]);
        }
      }
    } catch (e) {
      setError(e instanceof Error && e.message === 'INVALID_HEADERS' ? t('invalidHeaders') : t('requestFailed'));
    } finally {
      setBusy('');
    }
  };
  const pickPreset = (index: number) => {
    if (index < 0) { setUrl(''); setDisplay(''); setMode('auto'); }
    else { const [title, base, api] = presets[index]; setUrl(base); setDisplay(title); setMode(api); }
    // Never send the previous preset's secrets to another host.
    setKey(''); setReveal(false); setHeaders(''); setEndpoints({}); reset(); setCatalog([]); setExcluded(0);
    choose(new Set()); setQuery(''); setManual(false); setText('');
    (index < 0 ? urlField : keyField).current?.focus();
  };
  const status = (row: Test) => row.ok ? '✓ ' + row.latencyMs + ' ms'
    : row.code?.startsWith('MODEL_HTTP_') ? 'HTTP ' + row.code.slice(11) : t('testFailed');
  const request = (action: 'test' | 'detect') => {
    if (!catalog.length) { setError(t('pickFirst')); return; }
    setError(''); setInfo(''); setConfirm(action);
  };
  const ask = confirm && <div className="ms-ask" role="alert">
    <span>{t('charge', { n: confirm === 'detect' ? 4 : picked.length })}</span>
    <button onClick={() => setConfirm(undefined)}>{t('cancel')}</button>
    <button className="ms-primary" onClick={() => void run(confirm)}>{t('proceed')}</button>
  </div>;
  return <Dialog open onClose={() => { if (!busy || busy.startsWith('test')) { stop.current = true; close(); } }}
    title={t(initial ? 'edit' : 'add')} className="ms-dialog">
    <div className="ms-panel" data-testid="model-editor">
      <fieldset disabled={!!busy}>
        <div className="ms-fields">
          <div className="ms-line">
            <label htmlFor="ms-url">Base URL</label>
            <div className="ms-pair">
              <input ref={urlField} id="ms-url" value={url} placeholder="https://…/v1" spellCheck={false} autoComplete="off"
                onChange={e => {
                  const next = e.target.value;
                  if (URL.canParse(url) && (!URL.canParse(next) || new URL(next).origin !== new URL(url).origin)) {
                    setKey(''); setReveal(false); setHeaders(''); setEndpoints({});
                    if (!initial) { setDisplay(''); setCatalog([]); choose(new Set()); setExcluded(0); }
                  }
                  setUrl(next); reset();
                }}/>
              {!initial && <select aria-label={t('preset')} value={presets.findIndex(p => p[1] === url)}
                onChange={e => pickPreset(Number(e.target.value))}>
                <option value={-1}>{t('new')}</option>
                {presets.map(([title], i) => <option key={title} value={i}>{title}</option>)}
              </select>}
            </div>
          </div>
          <div className="ms-line">
            <span>{t('protocol')}</span>
            <div className="ms-flex">
              <div className="ms-segments" role="group" aria-label={t('protocol')}>
                {(['auto', ...modelApis] as const).map(api => <button key={api} aria-pressed={mode === api}
                  onClick={() => { reset(); setMode(api); }}>{api === 'auto' ? t('auto') : label(api)}</button>)}
              </div>
              <button className="ms-link" onClick={() => request('detect')}>{t('detect')}</button>
            </div>
          </div>
          <div className="ms-line">
            <label htmlFor="ms-key">API Key</label>
            <div className="ms-pair">
              <div className="ms-key"><input ref={keyField} autoFocus={!!template} id="ms-key" type={reveal ? 'text' : 'password'} value={key}
                autoComplete="new-password" placeholder={canKeepKey ? t('keyKeep') : textFor('newKeyHint')} spellCheck={false}
                onChange={e => { setKey(e.target.value); reset(); }}/>
                <button className="ms-link" aria-controls="ms-key" aria-label={t(reveal ? 'hide' : 'show')} onClick={() => setReveal(!reveal)}>
                  {reveal ? <EyeOff/> : <Eye/>}
                </button>
              </div>
              <button className={catalog.length ? '' : 'ms-primary'} data-testid="fetch-models" title={t('listOnly')}
                onClick={() => void run('list')}>{busy === 'list' ? <LoaderCircle className="animate-spin"/> : <RefreshCw/>}{t('list')}</button>
            </div>
          </div>
        </div>
        {confirm === 'detect' && ask}
        {detected.length > 0 && <div className="ms-flex ms-detections">{detected.map(row =>
          <button key={row.api} disabled={!row.ok} onClick={() => { setMode(row.api); setTests([]); }}>
            {label(row.api)} · {status(row)}
          </button>)}</div>}
        <div className="ms-section">
          <div className="ms-flex">
            <strong>{t('select')}</strong>
            {catalog.length > 0 && <span className="ms-count" aria-live="polite">{t('picked', { n: ids.size, total: catalog.length })}</span>}
            <button className="ms-link ms-end" aria-expanded={manual} onClick={() => setManual(!manual)}>
              {manual ? textFor('hideManual') : <><Plus/>{t('manual')}</>}
            </button>
          </div>
          {manual && <div className="ms-pair">
            <textarea autoFocus placeholder={t('addIds')} aria-label={t('addIds')} rows={2} value={text} onChange={e => setText(e.target.value)}/>
            <button disabled={!text.trim()} onClick={add}>{t('append')}</button>
          </div>}
          {catalog.length ? <>
            <div className="ms-flex ms-filters">
              <label className="ms-key"><Search/><input type="search" value={query} placeholder={t('filter')}
                onChange={e => setQuery(e.target.value)} aria-label={t('filter')}/></label>
              <button aria-pressed={only} className="ms-link" onClick={() => setOnly(!only)}>{only && <Check/>}{t('only')}</button>
              <button disabled={!visible.length} className="ms-link" onClick={() => choose(new Set([...ids, ...visible.map(m => m.id)]))}>{t('all')}</button>
              <button className="ms-link" disabled={!ids.size} onClick={() => choose(new Set())}>{t('clear')}</button>
            </div>
            <div className="ms-grid" data-testid="model-options">
              {visible.map(row => {
                const test = tests.find(r => r.modelId === row.id);
                return <button key={row.id} aria-pressed={ids.has(row.id)} title={row.id} onClick={() => {
                  const next = new Set(ids);
                  if (next.has(row.id)) next.delete(row.id); else next.add(row.id);
                  choose(next);
                }}>
                  <span className="ms-box">{ids.has(row.id) && <Check/>}</span>
                  <span className="ms-model">{row.name}{row.name !== row.id && <small>{row.id}</small>}</span>
                  {test && <small className={test.ok ? 'ms-ok' : 'ms-bad'}>{status(test)}</small>}
                </button>;
              })}
            </div>
            {!visible.length && <small>{t('empty')}</small>}
          </> : !manual && <div className="ms-empty"><Boxes size={18} />{t('listHint')}</div>}
          {excluded > 0 && <small>{t('other', { count: excluded })}</small>}
          {info && <small role="status">{info}</small>}
          {picked.length > 0 && <div className="ms-flex">
            <label htmlFor="ms-default">{t('default')}</label>
            <select id="ms-default" value={defaultId} onChange={e => setDefault(e.target.value)}>
              <option value="">{t('keep')}</option>
              {picked.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <button className="ms-link ms-end" onClick={() => request('test')}><Play/>{t('testing')}</button>
          </div>}
          {confirm === 'test' && ask}
        </div>
        {advanced && <div className="ms-section ms-advanced">
          <label>{t('displayName')}<input value={display} placeholder={t('autoname')} onChange={e => setDisplay(e.target.value)}/></label>
          {model && <>
            <label>{t('perModel')}<select value={model.id} onChange={e => setFocus(e.target.value)}>
              {picked.map(m => <option key={m.id} value={m.id}>{m.id}</option>)}
            </select></label>
            <label>{t('modelDisplayName')}<input value={model.name} onChange={e => patch({ name: e.target.value })}/></label>
            <label>{t('protocol')}<select value={model.api ?? ''} onChange={e => patch({ api: e.target.value as ModelApi || undefined })}>
              <option value="">{t('inherit')}</option>
              {modelApis.map(api => <option key={api} value={api}>{label(api)}</option>)}
            </select></label>
            {(['contextWindow','maxTokens'] as const).map(k => <label key={k}>{t(k === 'contextWindow' ? 'contextWindowOptional' : 'max')}
              <input type="number" min="1" value={model[k] ?? ''} placeholder={t('follow')}
                onChange={e => patch({ [k]: e.target.value ? Number(e.target.value) : undefined })}/>
            </label>)}
            <label>{t('reasoning')}<select value={String(model.reasoning ?? '')}
              onChange={e => patch({ reasoning: !e.target.value ? undefined : e.target.value === 'true' })}>
              <option value="">{t('follow')}</option><option value="true">{t('enable')}</option><option value="false">{t('disable')}</option>
            </select></label>
          </>}
          <details><summary>{t('more')}</summary>
            {modelApis.map(api => <label key={api}>{label(api)}
              <input value={endpoints[api] ?? ''} placeholder={t('inherit')} onChange={e => {
                const next = { ...endpoints }; if (e.target.value) next[api] = e.target.value; else delete next[api];
                setEndpoints(next); reset();
              }}/>
            </label>)}
          </details>
          <label className="ms-wide">{t('header')}
            <textarea rows={2} autoComplete="off" spellCheck={false} value={headers} placeholder={initial?.hasHeaders ? t('headerKeep') : t('headerHelp')}
              onChange={e => { setHeaders(e.target.value); reset(); }}/>
          </label>
          {initial?.hasHeaders && <label className="ms-wide"><input type="checkbox" checked={resetHeaders}
            onChange={e => { setResetHeaders(e.target.checked); reset(); }}/>{t('resetHeader')}</label>}
        </div>}
      </fieldset>
      <div className="ms-footer">
        {error && <div className="ms-bad ms-wide" role="alert">{error}</div>}
        <button className="ms-link" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}><SlidersHorizontal/>{t('advanced')}</button>
        {busy.startsWith('test') && <button onClick={() => { stop.current = true; }}>{t('stop')} {busy.slice(5)}</button>}
        <button className="ms-end" disabled={!!busy} onClick={close}>{t('cancel')}</button>
        <button className="ms-primary" data-testid="save-models" disabled={!!busy || !picked.length || !!confirm} onClick={() => void run('save')}>
          {busy && <LoaderCircle className="animate-spin"/>}{t(defaultId ? 'activate' : 'onlySave')}
        </button>
      </div>
    </div>
  </Dialog>;
}
