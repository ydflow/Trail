import React from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { ArrowLeft, Ellipsis, PanelLeftClose, PanelLeftOpen, PanelRightClose } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { agentPanelExpandedAtom, agentPanelVisibleAtom, agentSessionsDrawerAtom } from '../../atoms';
import { railFoldedAtom } from '../../atoms/assistantAtoms';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';

export function FocusHeader({ title }: { title: string }) {
  const { t } = useTranslation();
  const [folded, setFolded] = useAtom(railFoldedAtom);
  const expand = useSetAtom(agentPanelExpandedAtom);
  const drawer = useSetAtom(agentSessionsDrawerAtom);
  const visible = useSetAtom(agentPanelVisibleAtom);
  const back = () => { drawer(false); expand(false); };
  const label = t(folded ? 'navigation.focus.showRail' : 'navigation.focus.hideRail');
  return <div className="trail-agent-header focus-header">
    <button type="button" className="focus-rail-toggle" title={label + ' · Ctrl B'} aria-label={label}
      aria-expanded={!folded} onClick={() => setFolded(!folded)}>{folded ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>
    <button type="button" className="trail-assistant-drawer-trigger" aria-label={t('navigation.showSessions')}
      onClick={() => drawer(true)}><PanelLeftOpen size={18} /></button>
    <h1 className="trail-agent-title" title={title}>{title}</h1>
    <button type="button" className="focus-back" data-testid="assistant-expand" title={t('navigation.backToWorkspace') + ' · Esc'}
      aria-label={t('navigation.backToWorkspace')} onClick={back}><ArrowLeft size={16} /><span>{t('navigation.backToWorkspace')}</span></button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" aria-label={t('navigation.focus.more')}><Ellipsis size={18} /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="focus-menu">
        <DropdownMenuItem data-testid="assistant-collapse" onSelect={() => { back(); visible(false); }}>
          <PanelRightClose size={15} />{t('navigation.focus.hideAndReturn')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
