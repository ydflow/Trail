import React from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight, BookOpen, CircleAlert, ClipboardList, FileChartColumn, FolderOpen,
  History, LoaderCircle, NotebookPen, Orbit, PieChart, RefreshCw, ScanSearch, Telescope,
} from 'lucide-react';
import { deskPreview, workspaceRefreshAtom } from '../../../atoms';
import { useMode } from './DeskMode';
import { startResearchAtom } from './NewResearch';
import { Gem } from './SampleDesk';

export function SampleLink() {
  const { t } = useTranslation();
  const mode = useMode();
  if (!deskPreview || !mode || mode.sample) return null;
  return <button className="td-outline" data-testid="start-sample" title={t('workspaceStart.sampleBanner')}
    onClick={() => mode.setHidden(false)}>
    <Orbit size={17}/>{t('workspaceStart.seeSample')}
  </button>;
}

export function DraftLink({ testId }: { testId?: string }) {
  const { t } = useTranslation();
  const [draft, start] = useAtom(startResearchAtom);
  return <button className="td-primary" onClick={() => start()} data-testid={testId}>
    <NotebookPen size={17}/>{t(draft ? 'workspaceStart.resume' : 'workspaceStart.writeDraft')}
  </button>;
}

export function WorkspaceStatus({ error, detail, retry, children }: {
  error?: string; detail?: string; retry?: () => void; children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const reload = useSetAtom(workspaceRefreshAtom);
  if (!error) return <div className="ws-status" role="status"><LoaderCircle className="animate-spin" size={20}/>{t('navigation.pending')}</div>;
  return <div className="ws-status" role="alert">
    <CircleAlert size={26}/><strong>{error}</strong>{detail && <p>{detail}</p>}
    <div className="td-actions">
      <button className="td-outline" onClick={retry ?? (() => reload(n => n + 1))}>
        <RefreshCw size={15}/>{t('workspaceStart.retry')}
      </button>
      {children}
    </div>
  </div>;
}

const illustrations = {
  archive: FolderOpen, tasks: ClipboardList, thesis: History, methods: BookOpen,
  portfolio: PieChart, discover: ScanSearch, evaluation: Telescope, desk: FileChartColumn,
};

export function StartCard({ kind, children, footer, resume = false }: {
  kind: keyof typeof illustrations; children: React.ReactNode; footer?: React.ReactNode; resume?: boolean;
}) {
  const { t } = useTranslation();
  const Icon = resume ? NotebookPen : illustrations[kind];
  const intro = resume ? 'draft' : kind;
  return <section className="ws-start" data-testid={kind + '-start'}>
    <div className="ws-lead">
      <div>
        <h2><Gem/>{t('workspaceStart.' + intro + 'Title')}</h2>
        <p>{t('workspaceStart.' + intro + 'Text')}</p>
        <div className="td-actions">{children}</div>
      </div>
      <div className="ws-art" aria-hidden>
        <i/><i/><span><Icon size={36} strokeWidth={1.5}/></span>
      </div>
    </div>
    {footer && <div className="ws-foot">{footer}</div>}
  </section>;
}

export function NextLink({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button className="td-link" onClick={onClick}>{children}<ArrowUpRight size={15}/></button>;
}
