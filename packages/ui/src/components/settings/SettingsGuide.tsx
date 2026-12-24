import React from 'react';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, ChevronDown, KeyRound } from 'lucide-react';
import { settingsTabAtom, type SettingsTab } from '../../atoms';

const links: Record<Exclude<SettingsTab, 'llm'>, SettingsTab[]> = {
  general: ['llm', 'connections'], connections: ['llm', 'diagnostics'], skills: ['connections', 'performance'],
  performance: ['skills', 'evaluation'], evaluation: ['performance', 'diagnostics'], diagnostics: ['llm', 'connections'],
};

/** Local help is available before a model or conversation is set up. */
export function SettingsGuide() {
  const [tab, setTab] = useAtom(settingsTabAtom);
  const { t } = useTranslation();
  const model = tab === 'llm';
  return <section key={tab} className="ts-help" data-testid="settings-guide">
    <h2>{t(model ? 'settings.workspace.guide' : 'settings.tabs.' + tab)}</h2>
    <p>{t('settings.workspace.' + tab)}</p>
    {model && <div className="ts-privacy"><KeyRound size={15} aria-hidden="true" />{t('settings.workspace.keyHint')}</div>}
    <h3>{t(model ? 'settings.workspace.help' : 'settings.workspace.related')}</h3>
    {model ? ['protocols', 'noResults', 'fees'].map(topic => <details key={topic}>
      <summary>{t('settings.workspace.' + topic)}<ChevronDown size={15} aria-hidden="true" /></summary>
      <p>{t('settings.workspace.' + topic + 'Answer')}</p>
    </details>) : links[tab].map(id => <button type="button" key={id} onClick={() => setTab(id)}>
      {t('settings.tabs.' + id)}<ArrowUpRight size={15} aria-hidden="true" />
    </button>)}
  </section>;
}
