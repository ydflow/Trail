import React, { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Boxes, Eye, EyeOff, LoaderCircle, Play, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { modelApis, type CustomProviderModel, type ModelApi, type ModelChoice, type ProviderCheckResult,
  type ProviderDetails, type ProviderDraft } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { Dialog } from '../primitives/Dialog';
import { ModelCatalog } from './ModelCatalog';
import { apiLabel, headerValues, mergeCatalog, modelError, presets } from './modelSettings';

type Props = {
  initial?: ProviderDetails;
  preset?: number;
  hasKey?: boolean;
  current?: ModelChoice;
  close: () => void;
  saved: (name: string, id: string, tested: { ok: number; failed: number }) => void;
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
  const [directory, setDirectory] = useState<Set<string>>();
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [leaving, setLeaving] = useState<'close' | number>();
  const [changed, setChanged] = useState(false);
  const body = useRef<HTMLFieldSetElement>(null);
  const [progress, setProgress] = useState(0);
  const discard = useRef<HTMLButtonElement>(null);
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
  const unlisted = new Set(directory ? picked.filter(m => !directory.has(m.id)).map(m => m.id) : []);
  const replacing = current?.provider === name && !ids.has(current.id);
  const needsDefault = replacing && !defaultId;
  const tooMany = ids.size > 2000;
  const pendingText = !!text.trim();
  const hasDraft = changed || !!key || !!headers || !!text.trim() || !!resetHeaders;
  const probeId = defaultId || picked[0]?.id || catalog[0]?.id;
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [advanced]);
  useLayoutEffect(() => {
    if (leaving !== undefined) discard.current?.focus();
  }, [leaving]);
  const model = picked.find(m => m.id === focus) ?? picked[0];
  const effective = mode === 'auto' ? suggested ?? 'auto' : mode;
  const label = (api: ModelApi) => api === 'openai-completions' ? t('openai') : apiLabel[api];
  const message = (code: string) => t(modelError(code).split('.').at(-1)!) + (code.startsWith('MODEL_HTTP_') ? ' · HTTP ' + code.slice(11) : '');

  const reset = () => {
    setError(''); setInfo(''); setTests([]); setDetected([]); setSuggested(undefined); setConfirm(undefined);
  };
  const choose = (selection: Set<string>) => {
    setConfirm(undefined);
    setError('');
    setChanged(true);
    if (!selection.has(defaultId) && (!ids.size || defaultId)) {
      setDefault(!current && selection.size ? [...selection][0] : '');
    }
    setIds(selection);
  };
  const patch = (change: Partial<CustomProviderModel>) => {
    setChanged(true);
    setError('');
    setCatalog(rows => rows.map(m => m === model ? { ...m, ...change } : m));
    setTests(rows => rows.filter(r => r.modelId !== model.id));
    setConfirm(undefined);
  };
  const add = () => {
    const list = text.split(/[,\n，]+/).map(s => s.trim()).filter(Boolean);
    if (!list.length) return;
    setCatalog(mergeCatalog(catalog, list.map(id => ({ id, name: id }))));
    choose(new Set([...ids, ...list]));
    setCatalogVersion(v => v + 1);
    setText(''); setManual(false); setError('');
  };
  function checkFields() {
    const field = !URL.canParse(url) ? urlField : !canKeepKey && !key.trim() ? keyField : null;
    if (!field) return true;
    setError(field === urlField ? (url.trim() ? t('invalidUrl') : textFor('urlRequired')) : t(hasKey ? 'newKey' : 'keyRequired'));
    setAdvanced(false);
    requestAnimationFrame(() => field.current?.focus());
    return false;
  }
  const run = async (action: 'list' | 'test' | 'detect' | 'save') => {
    if (busy) return;
    setError(''); setInfo(''); setConfirm(undefined); stop.current = false;
    if (!checkFields()) return;
    if (action === 'save' && (needsDefault || tooMany || pendingText)) return;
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
        const selectedTests = tests.filter(row => ids.has(row.modelId));
        const ok = selectedTests.filter(row => row.ok).length;
        saved(name, defaultId, { ok, failed: selectedTests.length - ok });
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
        setDirectory(new Set(chat.map(m => m.id)));
        setCatalogVersion(v => v + 1);
        setExcluded(models.length - chat.length);
        setSuggested(api);
        if (!endpoints[api]) setUrl(baseUrl);
        setManual(!chat.length || !!text.trim());
        setInfo(!chat.length ? t('noList') : mode === 'auto' ? t('detected', { api: label(api) }) : '');
      } else if (action === 'detect') {
        const result = await client.llm.checkProvider({ ...draft, action, modelId: probeId });
        if (!result.ok) return setError(message(result.error.code));
        const rows = result.data.tests ?? [];
        setDetected(rows);
        if (rows.some(r => r.ok)) {
          setChanged(true); setMode(result.data.api); setTests([]); setInfo('');
          if (!endpoints[result.data.api]) setUrl(result.data.baseUrl);
        }
      } else {
        setTests([]);
        for (const [i, row] of picked.entries()) {
          if (stop.current) break;
          setProgress(i + 1);
          const result = await client.llm.checkProvider({ ...draft, action, modelId: row.id, api: row.api ?? effective });
          if (!result.ok) return setError(message(result.error.code));
          setTests(previous => [...previous, ...(result.data.tests ?? [])]);
        }
      }
    } catch (e) {
      setError(e instanceof Error && e.message === 'INVALID_HEADERS' ? t('invalidHeaders') : t('requestFailed'));
    } finally {
      setBusy(''); setProgress(0);
    }
  };
  const pickPreset = (index: number) => {
    if (index < 0) { setUrl(''); setDisplay(''); setMode('auto'); }
    else { const [title, base, api] = presets[index]; setUrl(base); setDisplay(title); setMode(api); }
    // Never send the previous preset's secrets to another host.
    setKey(''); setReveal(false); setHeaders(''); setEndpoints({}); reset(); setCatalog([]); setExcluded(0);
    setIds(new Set()); setDirectory(undefined); setDefault(''); setManual(false); setText(''); setChanged(false);
    requestAnimationFrame(() => (index < 0 ? urlField : keyField).current?.focus());
  };
  const status = (row: Test) => row.ok ? '✓ ' + row.latencyMs + ' ms'
    : row.code?.startsWith('MODEL_HTTP_') ? 'HTTP ' + row.code.slice(11) : t('testFailed');
  const request = (action: 'test' | 'detect') => {
    if (!catalog.length) { setError(t('pickFirst')); return; }
    if (!checkFields()) return;
    setError(''); setInfo(''); setConfirm(action);
  };
  function requestClose() {
    if (leaving !== undefined) { setLeaving(undefined); return; }
    if (confirm) { setConfirm(undefined); return; }
    if (busy) return;
    if (hasDraft) { setReveal(false); setLeaving('close'); }
    else close();
  }
  const locked = !!busy || leaving !== undefined || !!confirm;
  const messageText = error || (tooMany ? t('limit') : needsDefault ? t('replaceDefault') : pendingText && !manual ? t('enterId') : '');

  return <Dialog open onClose={requestClose}
    title={t(advanced ? 'advanced' : initial ? 'edit' : 'add')} className="ms-dialog">
    <div className="ms-panel ms-editor" data-testid="model-editor">
      <fieldset ref={body} disabled={locked} className="ms-editor-body">
        <div hidden={advanced}>
          <div className="ms-fields">
            <div className="ms-line">
              <label htmlFor="ms-name">{t('displayName')}</label>
              <div className="ms-pair">
                <input id="ms-name" autoComplete="off" value={display} placeholder={t('autoname')}
                  onChange={e => { setDisplay(e.target.value); setChanged(true); }}/>
                {!initial && <select aria-label={t('preset')} value={presets.findIndex(p => p[1] === url)}
                  onChange={e => {
                    const next = Number(e.target.value);
                    if (key || headers || ids.size || text.trim() || Object.keys(endpoints).length) setLeaving(next);
                    else pickPreset(next);
                  }}>
                  <option value={-1}>{t('new')}</option>
                  {presets.map(([title], i) => <option key={title} value={i}>{title}</option>)}
                </select>}
              </div>
            </div>
            <div className="ms-line">
              <label htmlFor="ms-url">Base URL</label>
              <div className="ms-pair">
                <input ref={urlField} autoFocus={!template && !initial} id="ms-url" value={url} placeholder="https://…/v1" spellCheck={false} autoComplete="off"
                  onChange={e => {
                    const next = e.target.value;
                    setChanged(true);
                    if (URL.canParse(url) && (!URL.canParse(next) || new URL(next).origin !== new URL(url).origin)) {
                      setKey(''); setReveal(false); setHeaders(''); setEndpoints({});
                      if (!initial && presets.some(([title, base]) => title === display && base === url)) setDisplay('');
                      setCatalog(initial ? picked : []); setDirectory(undefined); setExcluded(0);
                      if (!initial) { choose(new Set()); setText(''); }
                    } else if (directory && next !== url) { setCatalog(picked); setDirectory(undefined); setExcluded(0); }
                    setUrl(next); reset();
                  }}/>
              </div>
            </div>
            <div className="ms-line">
              <span>{t('protocol')}</span>
              <div className="ms-flex">
                <div className="ms-segments" role="group" aria-label={t('protocol')}>
                  {(['auto', ...modelApis] as const).map(api => <button key={api} aria-pressed={mode === api}
                    onClick={() => { if (api !== mode) { reset(); setMode(api); setChanged(true); } }}>{api === 'auto' ? t('auto') : label(api)}</button>)}
                </div>
                <button className="ms-link" title={!catalog.length ? t('detectHint') : undefined}
                  onClick={() => request('detect')}>{t('detect')}</button>
              </div>
            </div>
            <div className="ms-line">
              <label htmlFor="ms-key">API Key</label>
              <div className="ms-pair">
                <div className="ms-key"><input ref={keyField} autoFocus={!!template} id="ms-key" type={reveal ? 'text' : 'password'} value={key}
                  autoComplete="new-password" placeholder={canKeepKey ? t('keyKeep') : textFor('newKeyHint')} spellCheck={false}
                  onChange={e => {
                    setKey(e.target.value);
                    if (directory) { setDirectory(undefined); setCatalog(picked); setExcluded(0); }
                    reset();
                  }}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void run('list'); } }}/>
                  <button className="ms-link" aria-controls="ms-key" aria-label={t(reveal ? 'hide' : 'show')} onClick={() => setReveal(!reveal)}>
                    {reveal ? <EyeOff/> : <Eye/>}
                  </button>
                </div>
                <button className={catalog.length ? '' : 'ms-primary'} data-testid="fetch-models" title={t('listOnly')}
                  onClick={() => void run('list')}>{busy === 'list' ? <LoaderCircle className="animate-spin"/> : <RefreshCw/>}{t(directory ? 'listAgain' : 'list')}</button>
              </div>
            </div>
          </div>
          {detected.length > 0 && <div className="ms-flex ms-detections">{detected.map(row =>
            <button key={row.api} disabled={!row.ok} aria-pressed={row.api === mode}
              onClick={() => { setMode(row.api); setTests([]); setChanged(true); }}>
              {label(row.api)} · {status(row)}
            </button>)}</div>}
          <div className="ms-section">
            <div className="ms-flex">
              <strong>{t('select')}</strong>
              {catalog.length > 0 && <span className="ms-count" aria-live="polite">{t('picked', { n: ids.size, total: catalog.length })}</span>}
              <button className="ms-link ms-end" aria-expanded={manual} onClick={() => setManual(!manual)}>
                {manual ? textFor('hideManual') : <><Plus/>{t('manual')}</>}
              </button>
              {picked.length > 0 && <button className="ms-link" disabled={tooMany} onClick={() => request('test')}><Play/>{t('testing')}</button>}
            </div>
            {manual && <div className="ms-pair">
              <textarea autoFocus placeholder={t('addIds')} aria-label={t('addIds')} rows={2} value={text} onChange={e => setText(e.target.value)}/>
              <button disabled={!text.trim()} onClick={add}>{t('append')}</button>
            </div>}
            {catalog.length ? <ModelCatalog key={catalogVersion} {...{ catalog, ids, choose, tests, status, defaultId, unlisted }}/>
              : !manual && <div className="ms-empty"><Boxes size={18} />{t('listHint')}</div>}
            {(info || excluded > 0) && <small className="ms-info" role="status">
              {info} {excluded > 0 && t('other', { count: excluded })}
            </small>}
            {!!unlisted.size && <small className="ms-unlisted">{t('staleModels', { count: unlisted.size })}</small>}
          </div>
        </div>
        {advanced && <div className="ms-section ms-advanced">
          {model && <>
            <strong className="ms-wide">{t('roleModel')}</strong>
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
          <strong className="ms-wide">{t('requestSettings')}</strong>
          <details className="ms-wide"><summary>{t('more')}</summary>
            {modelApis.map(api => <label key={api}>{label(api)}
              <input value={endpoints[api] ?? ''} placeholder={t('inherit')} onChange={e => {
                const next = { ...endpoints }; if (e.target.value) next[api] = e.target.value; else delete next[api];
                setEndpoints(next); setChanged(true); reset();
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
        {leaving !== undefined ? <div className="ms-ask ms-wide" role="alert">
          <span>{t(leaving === 'close' ? 'discardTitle' : 'changePreset')}</span>
          <button ref={discard} onClick={() => setLeaving(undefined)}>{t('editAgain')}</button>
          <button className="ms-bad" onClick={() => {
            if (leaving === 'close') return close();
            setLeaving(undefined);
            pickPreset(leaving);
          }}>{t(leaving === 'close' ? 'discard' : 'switchPreset')}</button>
        </div> : confirm ? <div className="ms-ask ms-wide" role="alert">
          <span>{confirm === 'detect' && <strong>{t('testedModel', { id: probeId })} · </strong>}
            {t('charge', { n: confirm === 'detect' ? modelApis.length : picked.length })}</span>
          <button autoFocus onClick={() => setConfirm(undefined)}>{t('cancel')}</button>
          <button className="ms-primary" onClick={() => void run(confirm)}>{t('proceed')}</button>
        </div> : busy === 'test' ? <div className="ms-flex ms-wide">
          <LoaderCircle className="animate-spin" size={16}/>
          <span role="status">{t('checking', { n: progress, total: picked.length })}</span>
          <button className="ms-end" onClick={() => { stop.current = true; }}>{t('stop')}</button>
        </div> : <>
          {messageText && <div className="ms-bad ms-wide" role="alert">{messageText}</div>}
          <button className="ms-link" disabled={locked} aria-expanded={advanced} onClick={() => { setAdvanced(!advanced); setReveal(false); }}>
            {advanced ? <><ArrowLeft/>{t('backToModels')}</> : <><SlidersHorizontal/>{t('advanced')}</>}
          </button>
          {!!picked.length && <div className="ms-default-choice">
            <label htmlFor="ms-default">{t('default')}</label>
            <select id="ms-default" disabled={locked} value={defaultId}
              onChange={e => { setDefault(e.target.value); setChanged(true); setError(''); }}>
              {current?.provider !== name && <option value="">{t(current ? 'keep' : 'noDefault')}</option>}
              {needsDefault && <option disabled value="">{t('chooseDefault')}</option>}
              {picked.map(m => <option key={m.id} value={m.id}>{m.name || m.id}</option>)}
            </select>
          </div>}
          <button className="ms-end" disabled={locked} onClick={requestClose}>{t('cancel')}</button>
          <button className="ms-primary" data-testid="save-models" disabled={locked || !picked.length || needsDefault || tooMany || pendingText}
            onClick={() => void run('save')}>
            {busy === 'save' && <LoaderCircle className="animate-spin"/>}{t(busy === 'save' ? 'saving' : defaultId ? 'activate' : 'onlySave')}
          </button>
        </>}
      </div>
    </div>
  </Dialog>;
}
