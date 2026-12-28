import React, { createContext, useContext, useEffect, useState } from 'react';
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronDown, Database, Orbit, Radio, Sparkles } from 'lucide-react';
import { agentPanelVisibleAtom, desktopPageAtom, deskPreview, personalDesk, settingsTabAtom, showcase, workspaceRefreshAtom } from '../../../atoms';
import { persistedAtom } from '../../../lib/persistedPrefs';
import { useFinagentClient } from '../../../client';
import { Dialog } from '../../primitives/Dialog';
import { deskFeedAtom } from './deskFeed';
import type { DesktopIndex } from './useDesktopData';

// A new personal desk can be empty. Keep an explicit choice even without a feed.
const hideSamples = showcase || personalDesk
  ? atom<boolean | null>(personalDesk)
  : persistedAtom<boolean | null>('hideDeskSamples', null);

export function useDeskMode(index: DesktopIndex) {
  const { t } = useTranslation();
  const feed = useAtomValue(deskFeedAtom);
  const [hidden, setHidden] = useAtom(hideSamples);
  const page = useAtomValue(desktopPageAtom);
  const revision = useAtomValue(workspaceRefreshAtom);
  const { llm } = useFinagentClient();
  const [ai, setAi] = useState(false);
  const inSettings = page === 'settings';
  useEffect(() => {
    if (!deskPreview || inSettings) return;
    let stopped = false;
    // This lists local credential metadata only. Never charge for an automatic connection test.
    void llm.getProviders().then(result => {
      if (!stopped) setAi(result.ok && result.data.some(p => p.status === 'connected' && !!p.modelCount));
    }).catch(() => { if (!stopped) setAi(false); });
    return () => { stopped = true; };
  }, [llm, inSettings, revision]);

  const ownData = !!(index.versions?.length || index.runs?.length || index.reviews || index.tracking?.events.length);
  const available = !feed && !ownData && !index.incomplete && !index.loading;
  const sample = deskPreview && (hidden === null ? available : !hidden);
  const feedLabel = feed ? feed.kind === 'cached' ? '上次行情' : feed.kind === 'daily' ? feed.partial ? t('navigation.partialDaily') : '日线快照'
    : feed.partial ? '部分行情已连接' : '行情已连接' : '本地资料';
  return { sample, setHidden, label: sample ? '离线演示' : feedLabel, feedLabel, feed, ai };
}

export const DeskMode = createContext<ReturnType<typeof useDeskMode> | null>(null);
export const useMode = () => useContext(DeskMode);

export function useOpenSettings() {
  const tab = useSetAtom(settingsTabAtom);
  const navigate = useSetAtom(desktopPageAtom);
  return (id: 'llm' | 'connections') => {
    tab(id);
    navigate('settings');
  };
}

export function SourceControl({ children }: { children?: React.ReactNode }) {
  const mode = useMode();
  const settings = useOpenSettings();
  const showAssistant = useSetAtom(agentPanelVisibleAtom);
  const [open, setOpen] = useState(false);
  if (!deskPreview || !mode) return null;
  const { feed, label, feedLabel, setHidden, ai, sample } = mode;
  const time = feed && new Date(feed.stamp * 1000).toLocaleString('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  const close = () => setOpen(false);
  return <>
    <button data-testid="desk-source" data-feed={sample ? 'sample' : feed?.kind ?? 'local'}
      className="ds-source" onClick={() => setOpen(true)} title="查看数据来源和连接设置">
      <i />{label}<ChevronDown size={13} />
    </button>
    <Dialog open={open} onClose={close} title="数据与连接" className="ds-dialog">
      <div className="ds-source-details">
        <p>{sample ? '当前展示的是虚构行情和研究案例，不会写入你的档案或持仓。' :
          feed ? '行情来自已配置的数据源，报价以源时间为准。' : '正在使用本机资料。连接行情源后，研究台会自动更新。'}</p>
        <button onClick={() => { close(); settings('connections'); }}>
          <Radio size={19}/><span><strong>行情与财报</strong>
            <small>{feed ? feedLabel + ' · ' + time : '连接长桥或启用 Tushare，查看真实行情'}</small></span><ArrowRight size={16}/>
        </button>
        <button onClick={() => { close(); settings('llm'); }}>
          <Sparkles size={19}/><span><strong>AI 模型</strong>
            <small>{ai ? '已存储密钥，模型可用性以实际调用结果为准' : '配置 DeepSeek、通义千问、Kimi 或智谱'}</small></span><ArrowRight size={16}/>
        </button>
        <div><Database size={19}/><span><strong>本地档案</strong><small>演示案例与自己的研究分开展示</small></span></div>
        <button onClick={() => { setHidden(sample); if (!sample) showAssistant(true); close(); }} data-testid="desk-sample-toggle">
          <Orbit size={19}/><span><strong>{sample ? '退出离线演示' : '进入离线演示'}</strong>
            <small>{sample ? '返回我的行情、档案和助手' : '体验示例研究和本地问答，不调用在线模型'}</small></span><ArrowRight size={16}/>
        </button>
        {sample && children}
      </div>
    </Dialog>
  </>;
}
