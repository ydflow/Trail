import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { ArrowRight, ChevronDown, Database, Orbit, Radio, Sparkles } from 'lucide-react';
import { activeSessionIdAtom, desktopPageAtom, deskPreview, settingsTabAtom, workspaceRefreshAtom } from '../../../atoms';
import { persistedAtom } from '../../../lib/persistedPrefs';
import { useFinagentClient } from '../../../client';
import { Dialog } from '../../primitives/Dialog';
import { deskFeedAtom } from './deskFeed';
import type { DesktopIndex } from './useDesktopData';

const hideSamples = persistedAtom('hideDeskSamples', false);

export function useDeskMode(index: DesktopIndex) {
  const feed = useAtomValue(deskFeedAtom);
  const session = useAtomValue(activeSessionIdAtom);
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
  const sample = deskPreview && available && !hidden;
  const label = feed ? feed.kind === 'cached' ? '上次行情' : feed.kind === 'daily' ? '日线快照'
    : feed.partial ? '部分行情已连接' : '行情已连接' : sample ? '离线演示' : '本地资料';
  return { sample, available, hidden, setHidden, label, feed, ai, offlineAssistant: sample && !ai && !session };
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

export function SourceControl() {
  const mode = useMode();
  const settings = useOpenSettings();
  const [open, setOpen] = useState(false);
  if (!deskPreview || !mode) return null;
  const { feed, label, available, hidden, setHidden, ai, sample } = mode;
  const time = feed && new Date(feed.stamp * 1000).toLocaleString('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  const close = () => setOpen(false);
  return <>
    <button data-testid="desk-source" data-feed={feed?.kind ?? (sample ? 'sample' : 'local')}
      className="ds-source" onClick={() => setOpen(true)} title="查看数据来源和连接设置">
      <i />{label}<ChevronDown size={13} />
    </button>
    <Dialog open={open} onClose={close} title="数据与连接" className="ds-dialog">
      <div className="ds-source-details">
        <p>{sample ? '当前展示的是虚构行情和研究案例，不会写入你的档案或持仓。' :
          feed ? '行情来自已配置的数据源，报价以源时间为准。' : '正在使用本机资料。连接行情源后，研究台会自动更新。'}</p>
        <button onClick={() => { close(); settings('connections'); }}>
          <Radio size={19}/><span><strong>行情与财报</strong>
            <small>{feed ? label + ' · ' + time : '连接长桥或启用 Tushare，收到报价后自动切换'}</small></span><ArrowRight size={16}/>
        </button>
        <button onClick={() => { close(); settings('llm'); }}>
          <Sparkles size={19}/><span><strong>AI 模型</strong>
            <small>{ai ? '已存储密钥，模型可用性以实际调用结果为准' : '配置 DeepSeek、通义千问、Kimi 或智谱'}</small></span><ArrowRight size={16}/>
        </button>
        <div><Database size={19}/><span><strong>本地档案</strong><small>真实资料优先显示，演示内容单独展示</small></span></div>
        {available && <button onClick={() => { setHidden(!hidden); close(); }} data-testid="desk-sample-toggle">
          <Orbit size={19}/><span><strong>{hidden ? '恢复离线演示' : '退出离线演示'}</strong>
            <small>{hidden ? '在没有真实数据时显示案例' : '使用空白工作台，随时可以恢复'}</small></span><ArrowRight size={16}/>
        </button>}
      </div>
    </Dialog>
  </>;
}
