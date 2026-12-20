import React, { useEffect } from 'react';
import { ArrowUpRight, Languages, MonitorCog, Moon, Sun } from 'lucide-react';
import { useAtomValue, useSetAtom } from 'jotai';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { LOCALE_LABELS, type LocalePreference } from '@finagent/i18n';
import { llmStateAtom, settingsTabAtom, hydrateLlmAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { useTheme } from '../layout/ThemeProvider';
import { useI18n } from '../../i18n/I18nProvider';

/** Minimal, real app + agent-runtime information. */
export const GeneralTab: React.FC = () => {
  const state = useAtomValue(llmStateAtom);
  const switchTab = useSetAtom(settingsTabAtom);
  const hydrate = useSetAtom(hydrateLlmAtom);
  const client = useFinagentClient();
  useEffect(() => { void hydrate(client); }, [client, hydrate]);
  const { mode, setMode } = useTheme();
  const { t } = useTranslation();
  const { preference, changeLanguage } = useI18n();
  const model = state.model;

  const runtime = state.runtimeProvider === 'pi-runtime' ? 'Pi Runtime'
    : state.runtimeProvider === 'local' ? t('settings.workspace.local')
    : t(state.loading ? 'settings.workspace.pending' : 'settings.workspace.unknown');
  const level = t('settings.workspace.' + state.thinkingLevel, { defaultValue: state.thinkingLevel });
  const rows = [
    [t('settings.rows.agentRuntime'), runtime],
    [t('settings.rows.activeModel'), model?.name || model?.id || state.unavailableModel?.id || t('settings.workspace.awaiting')],
    [t('settings.rows.streaming'), t(state.isStreaming ? 'settings.workspace.streaming' : 'settings.workspace.idle')],
    [t('settings.rows.thinkingLevel'), model ? level : '—'],
  ];
  const themes = [
    { id: 'light', label: t('settings.themeLight'), icon: Sun },
    { id: 'dark', label: t('settings.themeDark'), icon: Moon },
    { id: 'system', label: t('settings.themeSystem'), icon: MonitorCog },
  ] as const;

  const changeLanguagePreference = async (next: LocalePreference) => {
    await changeLanguage(next);
    toast.success(
      next === 'system'
        ? t('settings.languageChanged')
        : `${t('settings.languageChanged')} (${LOCALE_LABELS[next]})`
    );
  };

  return (
    <div className="ts-general">
      <h2>{t('settings.workspace.display')}</h2>
      <section>
        <div className="ts-field">
          <Languages size={18} aria-hidden="true" />
          <div><h3>{t('settings.language')}</h3><p>{t('settings.languageDescription')}</p></div>
          <div className="w-40">
            <Select value={preference} onValueChange={(value) => void changeLanguagePreference(value as LocalePreference)}>
              <SelectTrigger aria-label={t('settings.language')}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="system">{t('settings.languageSystem')}</SelectItem>
                <SelectItem value="zh-CN">{LOCALE_LABELS['zh-CN']}</SelectItem>
                <SelectItem value="en-US">{LOCALE_LABELS['en-US']}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="ts-field">
          <MonitorCog size={18} aria-hidden="true" />
          <div><h3>{t('settings.theme')}</h3><p>{t('settings.themeDescription')}</p></div>
          <div className="ts-theme" role="group" aria-label={t('settings.theme')}>
            {themes.map(({ id, label, icon: Icon }) => <button key={id} type="button"
              aria-pressed={mode === id} onClick={() => setMode(id)}>
              <Icon size={15} aria-hidden="true" />{label}
            </button>)}
          </div>
        </div>
      </section>
      <div className="ts-section-head">
        <h2>{t('settings.workspace.live')}</h2>
        <button type="button" onClick={() => switchTab('llm')}>{t('settings.workspace.configure')}<ArrowUpRight size={15} /></button>
      </div>
      <section>
        <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {state.unavailableModel && <p className="ts-setup-note">{t('settings.model.missing', { id: state.unavailableModel.id })}</p>}
      </section>
    </div>
  );
};
