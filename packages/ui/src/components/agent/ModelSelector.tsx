import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Check, ChevronDown, LoaderCircle, Search } from 'lucide-react';
import { useAtom, useSetAtom } from 'jotai';
import { matchModel, modelError } from '../settings/modelSettings';
import '../settings/modelServices.css';
import type { LlmModel } from '@finagent/core';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { agentPanelExpandedAtom, navSectionAtom, settingsTabAtom, groupModelsByProvider, hydrateLlmAtom, llmCredentialsAtom, llmModelsAtom, llmStateAtom, refreshLlmModelsAtom, setLlmModelAtom } from '../../atoms';
import { useFinagentClient } from '../../client';

interface ModelSelectorProps { compact?: boolean; disabled?: boolean; managed?: boolean; onChanged?: () => void; }

/** Registry-driven model picker. Runtime state stays the source of truth. */
export const ModelSelector: React.FC<ModelSelectorProps> = ({ disabled = false, managed = false, compact, onChanged }) => {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const [state] = useAtom(llmStateAtom);
  const [models] = useAtom(llmModelsAtom);
  const [credentials, setCredentials] = useAtom(llmCredentialsAtom);
  const [query, setQuery] = useState('');
  const hydrate = useSetAtom(hydrateLlmAtom);
  const refreshModels = useSetAtom(refreshLlmModelsAtom);
  const setModel = useSetAtom(setLlmModelAtom);
  const [open, setOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const setTab = useSetAtom(settingsTabAtom);
  const navigate = useSetAtom(navSectionAtom);
  const expand = useSetAtom(agentPanelExpandedAtom);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The settings page already refreshes credentials, models and Pi state together.
  useEffect(() => {
    if (!managed) { void hydrate(client); void refreshModels(client); }
  }, [client, hydrate, refreshModels, managed]);
  useEffect(() => {
    if (!open) return;
    // Radix moves focus to the menu when its portal mounts.
    const frame = requestAnimationFrame(() => search.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [open]);
  useEffect(() => {
    if (!open || managed) return;
    let active = true;
    void client.llm.listCredentials().then(result => {
      if (active && result.ok) setCredentials(result.data);
    }).catch(() => { /* Existing labels are still usable offline. */ });
    return () => { active = false; };
  }, [client, open, managed, setCredentials]);
  const current = state.model;
  const currentLabel = state.loading ? t('agent.model.loading') : current ? current.name || `${current.provider}/${current.id}` : t(compact && state.error ? 'agent.model.unavailable' : 'agent.model.select');
  const display = (id: string) => credentials.find(c => c.provider === id)?.config?.displayName ?? id;
  const matching = open ? models.filter(m => matchModel(query, m.id, m.name, m.provider, display(m.provider))) : [];
  const groups = groupModelsByProvider(matching);

  function dismiss() { setOpen(false); setQuery(''); }
  const handleSelect = async (provider: string, modelId: string) => {
    if (busy) return;
    dismiss();
    if (current?.provider === provider && current.id === modelId) return;
    setBusy(true); setError(null);
    try {
      const result = await setModel({ client, provider, modelId });
      if (!result.ok) setError(t(modelError(result.error.code)));
      else onChanged?.();
    } catch {
      setError(t('settings.model.requestFailed'));
    } finally {
      setBusy(false);
    }
  };

  function onSearchKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') return;
    event.stopPropagation();
    if (event.nativeEvent.isComposing || !matching.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleSelect(matching[0].provider, matching[0].id);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const items = event.currentTarget.closest('[role="menu"]')?.querySelectorAll<HTMLElement>('[data-model-id]');
      if (items?.length) items[event.key === 'ArrowDown' ? 0 : items.length - 1].focus();
    }
  }

  return <div className="min-w-0">
    <DropdownMenu open={open} onOpenChange={next => { if (!next) dismiss(); else { setOpen(true); setError(null); } }}>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled || busy} title={current ? display(current.provider) + " · " + current.id : undefined} aria-label={t('agent.model.label')} className="flex max-w-[190px] items-center gap-1.5 rounded-[8px] border border-border bg-surface px-2.5 py-1.5 text-[12px] font-medium text-foreground/80 transition-colors hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-45">
          {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin text-accent" /> : null}<span className="truncate">{currentLabel}</span><ChevronDown className="h-3.5 w-3.5 shrink-0 text-foreground/42" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="ms-model-menu">
        <label className="ms-picker-search">
          <Search size={15} aria-hidden="true"/>
          <input ref={search} type="search" value={query} autoComplete="off"
            onChange={e => { setQuery(e.target.value); e.currentTarget.closest('[role="menu"]')?.scrollTo(0, 0); }}
            aria-label={t('settings.model.pickerSearch')} placeholder={t('settings.model.pickerSearch')} onKeyDown={onSearchKey}/>
        </label>
        {!groups.length && <div className="ms-picker-empty" role="status">
          {t(state.loading ? 'agent.model.loading' : models.length ? 'settings.model.emptySearch' : 'agent.model.none')}
        </div>}
        {groups.map(group => <React.Fragment key={group.provider}>
          <DropdownMenuLabel className="ms-picker-group"><span>{display(group.provider)}</span>{group.models.length}</DropdownMenuLabel>
          {group.models.map((model: LlmModel) => {
            const isCurrent = current?.provider === model.provider && current.id === model.id;
            return <DropdownMenuItem key={model.id} data-model-id={model.id} aria-current={isCurrent}
              onKeyDown={e => {
                if (e.key === 'ArrowUp' && model === matching[0]) {
                  e.preventDefault();
                  search.current?.focus();
                }
              }}
              onSelect={() => void handleSelect(model.provider, model.id)}>
              <span title={model.id}>{model.name || model.id}
                {model.name && model.name !== model.id && <small>{model.id}</small>}
              </span>
              {isCurrent && <Check size={15} aria-hidden="true"/>}
            </DropdownMenuItem>;
          })}
        </React.Fragment>)}
        {!managed && <DropdownMenuItem className="ms-picker-settings" onSelect={() => {
          expand(false);
          setTab('llm');
          navigate('settings');
        }}>{t('settings.model.lookup')}<ArrowUpRight size={14}/></DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
    {error && <div role="alert" className="mt-1 text-[11px] text-destructive">{error}</div>}
    {!error && state.error && (!compact || current) && <div role="status" className="trail-model-notice mt-1 text-[11px] text-foreground/42">{t('agent.model.unavailable')}</div>}
  </div>;
};
