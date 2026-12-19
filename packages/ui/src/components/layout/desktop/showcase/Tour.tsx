import React, { useLayoutEffect, useRef, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { desktopPageAtom } from '../../../../atoms';
import { Dialog } from '../../../primitives/Dialog';
import { SampleEvidenceInspector } from '../SampleEvidenceView';
import type { EvidenceId } from '../sampleEvidence';
import { interactions } from './interactions';
import type { Choice, Controls, Screen } from './controls';
import { tourSession, tourStart, type Slide } from './session';
import { views } from './views';
import { Rail } from './views/Rail';
import { common } from './common';
import { research } from './research';
import { review } from './review';
import { market } from './market';
import { lab } from './lab';
import './artwork.css';
import './tour.css';

type Sheet = { title: string; text: string; actions?: Choice[]; save?: (value: string) => void; submit?: string };
function Prompt({ sheet, close }: { sheet: Sheet; close: () => void }) {
  const { title, text, actions, save } = sheet;
  const [value, setValue] = useState(text);
  return <Dialog open title={title} onClose={close} className="ds-dialog tour-sheet">
    {save ? <form onSubmit={e => {
      e.preventDefault();
      if (!value.trim()) return;
      close();
      save(value.trim());
    }}>
      <textarea aria-label={title} rows={4} value={value} maxLength={800} onChange={e => setValue(e.target.value)}
        onKeyDown={e => { if (!e.nativeEvent.isComposing && e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault(); e.currentTarget.form?.requestSubmit();
        } }}/>
      <div className="tour-actions">
        <button type="button" onClick={close}>取消</button>
        <button type="submit" disabled={!value.trim()}>{sheet.submit ?? '保存'}</button>
      </div>
    </form> : <>
      {text && <p>{text}</p>}
      <div className="tour-actions">{actions?.map(({ label, run }, i) =>
        <button key={i} onClick={() => { close(); run(); }}>{label}</button>)}</div>
    </>}
    <small>离线演示 · 所有更改仅在本次体验中有效</small>
  </Dialog>;
}

export default function Tour({ start }: { start: Slide }) {
  const state = useAtomValue(tourSession);
  const setStart = useSetAtom(tourStart);
  const navigate = useSetAtom(desktopPageAtom);
  const [route, setRoute] = useState({ page: start, revision: 0 });
  const { page, revision } = route;
  const history = useRef<{ page: Slide; focus?: string }[]>([]);
  const restore = useRef<string>();
  const canvas = useRef<HTMLDivElement>(null);
  const [sheet, showSheet] = useState<Sheet>();
  const [source, showSource] = useState<EvidenceId>();
  const [notice, notify] = useState('');
  const [collapsed, collapse] = useState(false);
  const [full, expand] = useState(false);
  const View = views[page];

  useLayoutEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => notify(''), 3100);
    return () => clearTimeout(timer);
  }, [notice]);

  useLayoutEffect(() => {
    const root = canvas.current!;
    const frame = root.parentElement!;
    const scale = () => {
      const width = collapsed ? 1314 : 1536;
      const fit = Math.min(frame.clientWidth / width, frame.clientHeight / 960);
      root.style.zoom = String(full ? 1 : Math.max(0.56, fit));
    };
    const observer = new ResizeObserver(scale);
    observer.observe(frame);
    scale();
    return () => observer.disconnect();
  }, [route, collapsed, full]);

  useLayoutEffect(() => {
    const root = canvas.current!;
    const handlers = interactions(root);
    // A choice sheet temporarily owns focus, so retain the opener inside the canvas.
    let focus: string | undefined;
    function rememberFocus(e: FocusEvent) {
      let node = e.target as Element;
      const path = [];
      while (node !== root && node.parentElement) {
        const index = Array.from(node.parentElement.children).indexOf(node);
        path.unshift(node.localName + ':nth-child(' + (index + 1) + ')');
        node = node.parentElement;
      }
      focus = path.length ? ':scope > ' + path.join(' > ') : undefined;
    }
    root.addEventListener('focusin', rememberFocus);
    function visit(next: Screen, remember = true) {
      if (next !== page) notify('');
      showSource(undefined);
      showSheet(undefined);
      if (next === 'desk') {
        setStart(undefined);
        navigate('desk');
        return;
      }
      if (remember && next !== page) history.current.push({ page, focus });
      if (next === page) restore.current = focus;
      setRoute({ page: next, revision: revision + 1 });
    }
    const back = () => {
      const previous = history.current.pop();
      restore.current = previous?.focus;
      visit(previous?.page ?? 'desk', false);
    };
    const control: Controls = {
      root, state, page, go: next => visit(next), back,
      refresh: () => visit(page), toast: notify, evidence: showSource,
      ...handlers, route: (selector, next, label) => handlers.bind(selector, () => visit(next), label),
      dialog: (title, text, actions) => showSheet({ title, text, actions }),
      edit: (title, text, save, submit) => showSheet({ title, text, save, submit }),
      choose: (title, options, select) => showSheet({
        title, text: '', actions: options.map((label, i) => ({ label, run: () => select(label, i) })),
      }),
    };
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.isComposing || document.querySelector('[role="dialog"]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault(); visit('entry'); return;
      }
      if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')) return;
      if (e.key === 'Escape') handlers.escape(back);
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); back(); }
    };
    window.addEventListener('keydown', key);
    // Install once on the final mount, including React development strict mode.
    let disposed = false;
    queueMicrotask(() => {
      if (disposed) return;
      common(control);
      research(control);
      review(control);
      market(control);
      lab(control);
      handlers.on(root.querySelector('.brand .lucide-panel-left'), () => collapse(true), '收起导航');
      handlers.on(root.querySelector('.top .lucide-maximize'), () => expand(v => !v), '切换原始尺寸');
      if (restore.current) {
        const target = root.querySelector<HTMLElement>(restore.current);
        restore.current = undefined;
        if (target?.matches('[data-action],button,input,textarea,select')) target.focus({ preventScroll: true });
      }
      if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
      root.dataset.ready = 'true';
    });
    return () => {
      disposed = true;
      root.removeEventListener('focusin', rememberFocus);
      handlers.dispose();
      window.removeEventListener('keydown', key);
    };
  }, [route, page, revision, state, navigate, setStart]);

  return <div className="trail-desktop tour-frame" data-testid="desktop" data-page={page} data-sample="true"
    data-collapsed={collapsed || undefined} data-full={full || undefined}>
    <div ref={canvas} key={revision} className="tour-canvas row desk" data-screen={page}
      tabIndex={-1} data-testid={'sample-' + page}>
      <Rail/><View/>
    </div>
    <nav className="tour-nav" aria-label="演示控制">
      {collapsed && <button onClick={() => collapse(false)}>展开导航</button>}
      <button onClick={() => { setStart(undefined); navigate('desk'); }}>研究台</button>
      <button onClick={() => expand(v => !v)}>{full ? '适应窗口' : '原始尺寸'}</button>
    </nav>
    {sheet && <Prompt key={sheet.title} sheet={sheet} close={() => showSheet(undefined)}/>}
    {source && <SampleEvidenceInspector id={source} open={showSource} close={() => showSource(undefined)}/>}
    {notice && <div className="tour-toast" role="status">{notice}</div>}
  </div>;
}
