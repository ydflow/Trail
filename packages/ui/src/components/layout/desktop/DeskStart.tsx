import React from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Boxes, ChartSpline, ChevronRight, Cpu, Radio, Wallet } from 'lucide-react';
import { desktopPageAtom } from '../../../atoms';
import { useMode, useOpenSettings } from './DeskMode';
import { startResearchAtom } from './NewResearch';
import { DraftLink, NextLink, SampleLink, StartCard } from './WorkspaceStart';

const questions = { cash: Wallet, profit: ChartSpline, inventory: Boxes };

export function DeskStart() {
  const { t } = useTranslation();
  const [draft, start] = useAtom(startResearchAtom);
  const go = useSetAtom(desktopPageAtom);
  const mode = useMode();
  const settings = useOpenSettings();
  const tr = (key: string) => t('workspaceStart.' + key);
  return <>
    <StartCard kind="desk" resume={draft}>
      <DraftLink testId="desk-new"/>
      <SampleLink/>
      <NextLink onClick={() => go('graph')}>{tr('graphOutline')}</NextLink>
    </StartCard>
    {!draft && <section className="ws-ideas">
      <h2>{tr('ideas')}<small>{tr('useIdeas')}</small></h2>
      <div>
        {Object.entries(questions).map(([key, Icon]) =>
          <button key={key} onClick={() => start(tr(key + 'Question'))} data-testid={'desk-topic-' + key}>
            <span><Icon size={17}/>{tr(key)}<ArrowUpRight size={16}/></span>
            <strong>{tr(key + 'Title')}</strong>
          </button>)}
      </div>
    </section>}
    <div className="ws-settings">
      <button onClick={() => settings('connections')} data-testid="desk-connect">
        <Radio/><div><strong>{tr('feeds')}</strong><small>{tr(mode?.feed ? 'feedReady' : 'feedSetup')}</small></div><ChevronRight/>
      </button>
      <button onClick={() => settings('llm')} data-testid="desk-models">
        <Cpu/><div><strong>{tr('models')}</strong><small>{tr(mode?.ai ? 'modelReady' : 'modelSetup')}</small></div><ChevronRight/>
      </button>
    </div>
  </>;
}
