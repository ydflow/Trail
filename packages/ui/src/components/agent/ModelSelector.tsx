import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, LoaderCircle } from 'lucide-react';
import { useAtom, useSetAtom } from 'jotai';
import { matchModel } from '../settings/modelSettings';
import type { LlmModel } from '@finagent/core';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { groupModelsByProvider, hydrateLlmAtom, llmCredentialsAtom, llmModelsAtom, llmStateAtom, refreshLlmModelsAtom, setLlmModelAtom } from '../../atoms';
import { useFinagentClient } from '../../client';

interface ModelSelectorProps { disabled?: boolean; }

/** Registry-driven model picker. Runtime state stays the source of truth. */
export const ModelSelector: React.FC<ModelSelectorProps> = ({ disabled = false }) => {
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { void hydrate(client); void refreshModels(client); }, [client, hydrate, refreshModels]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void client.llm.listCredentials().then(result => {
      if (active && result.ok) setCredentials(result.data);
    });
    return () => { active = false; };
  }, [client, open, setCredentials]);
  const current = state.model;
  const currentLabel = state.loading ? t('agent.model.loading') : current ? current.name || `${current.provider}/${current.id}` : t('agent.model.select');
  const display = (id: string) => credentials.find(c => c.provider === id)?.config?.displayName ?? id;
  const groups = groupModelsByProvider(models.filter(m => matchModel(query, m.id, m.name, m.provider, display(m.provider))));

  const handleSelect = async (provider: string, modelId: string) => {
    setBusy(true); setError(null);
    const result = await setModel({ client, provider, modelId });
    setBusy(false);
    if (!result.ok) setError(result.error.message);
    else setOpen(false);
  };

  return <div className="min-w-0">
    <DropdownMenu open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery(''); }}>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled || busy} aria-label={t('agent.model.label')} className="flex max-w-[190px] items-center gap-1.5 rounded-[8px] border border-border bg-surface px-2.5 py-1.5 text-[12px] font-medium text-foreground/80 transition-colors hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-45">
          {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin text-accent" /> : null}<span className="truncate">{currentLabel}</span><ChevronDown className="h-3.5 w-3.5 shrink-0 text-foreground/42" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-72 overflow-y-auto">
        <input type="search" className="sticky top-0 z-10 mb-1 w-full rounded-lg border border-border bg-surface px-2 py-2 text-xs"
          value={query} onChange={e => setQuery(e.target.value)} placeholder={t('settings.model.filter')}
          aria-label={t('settings.model.filter')} onKeyDown={e => { if (!['Escape','ArrowUp','ArrowDown'].includes(e.key)) e.stopPropagation(); }}/>
        {groups.length === 0 && !state.loading ? <div className="px-3 py-4 text-center text-[12px] text-foreground/42">{t('agent.model.none')}</div> : groups.map((group) => <React.Fragment key={group.provider}>
          <DropdownMenuLabel>{display(group.provider)}</DropdownMenuLabel>
          {group.models.map((model: LlmModel) => {
            const isCurrent = current?.provider === model.provider && current.id === model.id;
            return <DropdownMenuItem key={`${model.provider}/${model.id}`} onSelect={() => void handleSelect(model.provider, model.id)} className={isCurrent ? 'text-foreground' : 'text-foreground/72'}><span title={model.id} className="min-w-0 flex-1 truncate">{model.name || model.id}</span>{isCurrent && <Check className="h-3.5 w-3.5 text-accent" />}</DropdownMenuItem>;
          })}
        </React.Fragment>)}
      </DropdownMenuContent>
    </DropdownMenu>
    {error && <div className="mt-1 text-[11px] text-destructive">{error}</div>}
    {!error && state.error && <div role="status" title={state.error} className="trail-model-notice mt-1 text-[11px] text-foreground/42">{t('agent.model.unavailable')}</div>}
  </div>;
};
