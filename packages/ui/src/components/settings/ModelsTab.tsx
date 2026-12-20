import React, { useEffect, useRef, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ChevronRight, KeyRound, LoaderCircle, Plus, RefreshCw, Server, Sparkles } from 'lucide-react';
import type { ApiResult, ProviderDetails } from '@finagent/core';
import { llmStateAtom, llmModelsAtom, llmProvidersAtom, llmCredentialsAtom, refreshLlmSettingsAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import { ModelSelector } from '../agent/ModelSelector';
import { ThinkingSelector } from '../agent/ThinkingSelector';
import { ModelEditor } from './ModelEditor';
import { modelError, apiLabel, presets } from './modelSettings';
import './modelServices.css';

// Bundled Lobe Icons, @lobehub/icons-static-svg 1.107.0 (MIT).
const marks: Record<string, string> = {
  '蚂蚁百灵': new URL('../../assets/providers/ling-color.svg', import.meta.url).href,
  DeepSeek: new URL('../../assets/providers/deepseek-color.svg', import.meta.url).href,
  '通义千问': new URL('../../assets/providers/qwen-color.svg', import.meta.url).href,
  Kimi: new URL('../../assets/providers/kimi-color.svg', import.meta.url).href,
  '智谱 GLM': new URL('../../assets/providers/zhipu-color.svg', import.meta.url).href,
  OpenAI: new URL('../../assets/providers/openai.svg', import.meta.url).href,
  Anthropic: new URL('../../assets/providers/anthropic.svg', import.meta.url).href,
  Gemini: new URL('../../assets/providers/gemini-color.svg', import.meta.url).href,
};

function ProviderMark({ label }: { label?: string }) {
  return label && Object.hasOwn(marks, label)
    ? <span className="ms-mark"><img src={marks[label]} width="26" height="26" alt="" /></span>
    : <span className="ms-symbol"><Server/></span>;
}

export const ModelsTab: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { t } = useTranslation(undefined, { keyPrefix: 'settings.model' });
  const { t: text } = useTranslation(undefined, { keyPrefix: 'settings.workspace' });
  const client = useFinagentClient();
  const state = useAtomValue(llmStateAtom);
  const models = useAtomValue(llmModelsAtom);
  const providers = useAtomValue(llmProvidersAtom);
  const credentials = useAtomValue(llmCredentialsAtom);
  const refresh = useSetAtom(refreshLlmSettingsAtom);
  const [editor, setEditor] = useState<{ initial?: ProviderDetails; preset?: number; hasKey?: boolean }>();
  const [tested, setTested] = useState<Record<string, number>>({});
  const [removing, setRemoving] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [builtin, setBuiltin] = useState('');
  const keyField = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState('');
  const [probe, setProbe] = useState('');
  const current = state.model;

  useEffect(() => { void refresh(client); }, [client, refresh]);
  const run = async (operation?: () => Promise<ApiResult<unknown>>, expected?: { name: string; id: string }) => {
    setBusy(true); setProblem(''); setNotice(''); setRemoving(''); setProbe('');
    try {
      const result = await operation?.();
      if (result && !result.ok) {
        setProblem(t(modelError(result.error.code).split('.').at(-1)!));
        return;
      }
      setInput(''); setBuiltin('');
      await refresh(client);
      if (expected) {
        const after = await client.llm.getState();
        if (expected.id && (!after.ok || after.data.model?.id !== expected.id || after.data.model.provider !== expected.name)) {
          setProblem(t('unavailable'));
        } else setNotice(t('saved'));
      }
    } catch { setProblem(t('requestFailed')); }
    finally { setBusy(false); }
  };
  const stored = credentials.filter(c => c.config);
  const missing = state.unavailableModel;
  const native = providers.filter(p => p.provider !== 'runtime' && !stored.some(c => c.provider === p.provider) &&
    (p.status === 'connected' || credentials.some(c => c.provider === p.provider)
      || (missing?.provider === p.provider && presets.some(([label]) => label.toLowerCase() === p.provider.toLowerCase()))));
  const missingBuiltin = native.find(p => p.provider === missing?.provider &&
    p.status === 'missing_credential' && !credentials.some(c => c.provider === p.provider && c.configured));
  const missingCustom = stored.find(c => c.provider === missing?.provider)?.config;
  const openKey = (id: string) => {
    if (builtin === id) {
      keyField.current?.focus();
      return;
    }
    setBuiltin(id);
    setInput('');
    setProbe('');
    setRemoving('');
  };
  const hasIssues = state.error || providers.some(p => p.provider === 'runtime');
  const begin = (initial?: ProviderDetails, preset?: number) => {
    setNotice(''); setProblem(''); setRemoving(''); setEditor({ initial, preset, hasKey: credentials.find(c => c.provider === initial?.name)?.configured });
  };
  const rename = (id: string) => stored.find(c => c.provider === id)?.config?.displayName
    ?? native.find(p => p.provider === id)?.displayName ?? id;
  const hasProviders = !!(stored.length || native.length);
  const canSelect = !!(current || models.length);
  return <div className={"ms-panel ms-home" + (compact ? " ms-compact" : "")} data-testid="model-services">
    <div className="ms-flex ms-toolbar">
      <h2>{canSelect || missing ? t('default') : text('access')}</h2>
      <button className="ms-primary ms-end" data-testid="add-provider" disabled={busy} onClick={() => begin()}><Plus/>{t('add')}</button>
    </div>
    <div className="ms-default">
      <span className="ms-symbol">{missing ? <KeyRound/> : <Sparkles/>}</span>
      <div className="ms-summary">
        <strong>{current ? rename(current.provider) : missing
          ? text('defaultMissing', { id: missing.id }) : state.loading ? text('pending')
            : canSelect ? text('noDefault') : text('first')}</strong>
        <small>{missing ? text('restore') : !canSelect ? text('providerHint') : text('selectHint')}</small>
      </div>
      {missingBuiltin && <button disabled={busy} onClick={() => openKey(missingBuiltin.provider)}>
        {text('addKey')}<ChevronRight/>
      </button>}
      {missingCustom && <button disabled={busy} onClick={() => begin(missingCustom)}>{t('manage')}<ChevronRight/></button>}
      {canSelect && <div className="ms-flex ms-pickers">
        <ModelSelector disabled={busy}/>{current && <ThinkingSelector disabled={busy}/>}
      </div>}
    </div>
    {hasIssues && <div className="ms-ask">
      <span>{t('runtime')}</span>
      {client.diagnostics && <button disabled={busy} onClick={() => void run(() => client.diagnostics!.restartRuntime())}>
        <RefreshCw/>{t('repair')}
      </button>}
    </div>}
    {problem && <div className="ms-bad" role="alert">{problem}</div>}
    {notice && <div className="ms-ok" role="status">{notice}</div>}
    {hasProviders && <div className="ms-flex ms-toolbar">
      <h2>{t('accounts')} <span className="ms-total">{stored.length + native.length}</span></h2>
      <button className="ms-link ms-end" disabled={busy} onClick={() => void refresh(client)}>
        {busy || state.loading ? <LoaderCircle className="animate-spin"/> : <RefreshCw/>}{t('refresh')}
      </button>
    </div>}
    {hasProviders && <div className="ms-card">
      {stored.map(({ provider, config: detail, configured }) => {
        const config = detail!;
        const off = config.enabled === false;
        const selected = current?.provider === provider;
        const ready = models.some(m => m.provider === provider);
        const protocol = apiLabel[config.api as keyof typeof apiLabel] ?? config.api;
        return <div key={provider} className="ms-account">
          <div className="ms-flex">
            <ProviderMark label={presets.find(([, base]) => base === config.baseUrl)?.[0]}/>
            <div className="ms-name"><strong>{config.displayName || provider}</strong>
              {selected && <span className="ms-tag">{t('active')}</span>}
              <small>{protocol} · {t('modelsCount', { count: config.models.length })} · {
                off ? t('disabled') : !configured ? t('needsKey') : !ready ? t('statusUnavailable') :
                tested[provider] ? t('tested') + ' ' + tested[provider] : t('configured') + ' · ' + t('untested')
              }</small>
              <small>{config.baseUrl}</small>
            </div>
            <div className="ms-flex ms-actions">
              <button disabled={busy} onClick={() => begin(config)}>{t('manage')}<ChevronRight/></button>
              <button className="ms-link" disabled={busy} onClick={() => void run(() => client.llm.setProviderEnabled(provider, off))}>
                {t(off ? 'enable' : 'disable')}
              </button>
              <button className="ms-link" disabled={busy} onClick={() => setRemoving(provider)}>{t('remove')}</button>
            </div>
          </div>
          {removing === provider && <div className="ms-ask">
            <span>{t('removeAsk', { name: config.displayName })}</span>
            <button onClick={() => setRemoving('')}>{t('cancel')}</button>
            <button className="ms-bad" onClick={() => void run(() => client.llm.removeCustomProvider(provider))}>{t('remove')}</button>
          </div>}
        </div>;
      })}
      {native.map(p => {
          const id = p.provider;
          const hasKey = credentials.some(c => c.provider === id && c.configured);
          const model = models.find(m => m.provider === id && (current?.provider !== id || m.id === current.id));
          return <div className="ms-account" key={id}>
            <div className="ms-flex">
              <ProviderMark label={presets.find(([title]) => title.toLowerCase() === id.toLowerCase())?.[0]}/>
              <div className="ms-name"><strong>{p.displayName ?? id}</strong>
                {current?.provider === id && <span className="ms-tag">{t('active')}</span>}
                <small>{t('builtin')} · {t(p.status === 'connected' ? 'configured' : p.status === 'missing_credential' ? 'needsKey' : 'statusUnavailable')}</small>
              </div>
              <button disabled={busy} aria-expanded={builtin === id} onClick={() => openKey(id === builtin ? '' : id)}>{t('apiKey')}</button>
              {model && <button onClick={() => setProbe(id)}>{t('test')}</button>}
            </div>
            {builtin === id && <div className="ms-flex ms-native">
              <input ref={keyField} autoFocus className="ms-name" aria-label={text('keyFor', { name: p.displayName ?? id })}
                type="password" autoComplete="new-password" value={input} placeholder={text('keyFor', { name: p.displayName ?? id })}
                onChange={e => setInput(e.target.value)}/>
              <button disabled={busy || !input.trim()} onClick={() => void run(() => client.llm.setCredential(id, input.trim()))}>{t('saveKey')}</button>
              {hasKey && <button onClick={() => setRemoving(id)}>{t('deleteKey')}</button>}
            </div>}
            {removing === id && <div className="ms-ask"><span>{t('deleteKey')} · {id}?</span>
              <button onClick={() => setRemoving('')}>{t('cancel')}</button>
              <button className="ms-bad" onClick={() => void run(() => client.llm.removeCredential(id))}>{t('remove')}</button>
            </div>}
            {probe === id && model && <div className="ms-ask">
              <span>{t('testInfo', { model: model.id })} · {t('charge', { n: 1 })}</span>
              <button onClick={() => setProbe('')}>{t('cancel')}</button>
              <button disabled={busy} onClick={() => void run(async () => {
                const result = await client.llm.testProvider(id, model.id);
                if (result.ok && result.data.ok) setNotice(t('tested') + ' · ' + result.data.latencyMs + ' ms');
                else setProblem(t('testFailed'));
                return result;
              })}>{t('proceed')}</button>
            </div>}
          </div>;
        })}
    </div>}
    <div className="ms-flex ms-toolbar">
      <h2>{text('templates')}</h2>
      {!hasProviders && <button className="ms-link ms-end" disabled={busy || state.loading} onClick={() => void refresh(client)}>
        <RefreshCw/>{t('refresh')}
      </button>}
    </div>
    <div className="ms-presets">
      {presets.map(([title, , api], index) => <button key={title} onClick={() => begin(undefined, index)} disabled={busy}>
        <ProviderMark label={title}/><span>{title}<small>{apiLabel[api]}</small></span><Plus/>
      </button>)}
    </div>
    {editor && <ModelEditor {...editor} current={current} close={() => setEditor(undefined)} saved={(name, id, count) => {
      setEditor(undefined);
      setTested(previous => ({ ...previous, [name]: count }));
      void run(undefined, { name, id });
    }}/>}
  </div>;
};
