import React from 'react';
import { Activity, ChartNoAxesCombined, ClipboardCheck, Link2, Boxes, SlidersHorizontal, SlidersVertical, type LucideIcon } from 'lucide-react';
import './settings.css';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import type { SettingsTab } from '../../atoms';
import { settingsTabAtom } from '../../atoms';
import { GeneralTab } from './GeneralTab';
import { ModelsTab } from './ModelsTab';
import { ConnectionsCenter } from './ConnectionsCenter';
import { SkillsView } from './SkillsView';
import { DiagnosticsTab } from './DiagnosticsTab';
import { EvaluationSettingsTab } from './EvaluationSettingsTab';
import { PerformanceView } from '../performance/PerformanceView';
import { TabPanel, Tabs, TabsList, TabsTrigger, tabTriggerProps } from '../ui/tabs';

const tabs: [SettingsTab, LucideIcon][] = [
  ['general', SlidersHorizontal], ['llm', Boxes], ['connections', Link2],
  ['skills', SlidersVertical], ['performance', ChartNoAxesCombined], ['evaluation', ClipboardCheck], ['diagnostics', Activity],
];

export const SettingsView: React.FC<{ tools?: React.ReactNode }> = ({ tools }) => {
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useAtom(settingsTabAtom);
  return (
    <section className="trail-settings" lang={i18n.language} aria-label={t('settings.title')}>
      <header className="ts-header">
        {tools && <h1>{t('settings.title')}</h1>}
        <Tabs value={tab} onValueChange={value => setTab(value as SettingsTab)} className="ts-nav">
          <TabsList className="ts-tabs" aria-label={t('settings.title')}>
            {tabs.map(([id, Icon]) => <TabsTrigger key={id} value={id} {...tabTriggerProps('settings', id)}>
              <Icon size={16} aria-hidden="true" />{t('settings.tabs.' + id)}
            </TabsTrigger>)}
          </TabsList>
        </Tabs>
        {tools && <div className="ts-actions">{tools}</div>}
      </header>
      <TabPanel key={tab} idPrefix="settings" value={tab} className="ts-scroll">
        <div className="ts-body" data-tab={tab}>
          {tab === 'general' && <GeneralTab />}
          {tab === 'llm' && <ModelsTab />}
          {tab === 'connections' && <ConnectionsCenter />}
          {tab === 'skills' && <SkillsView />}
          {tab === 'diagnostics' && <DiagnosticsTab />}
          {tab === 'performance' && <PerformanceView />}
          {tab === 'evaluation' && <EvaluationSettingsTab />}
        </div>
      </TabPanel>
    </section>
  );
};
