import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import * as Popover from '@radix-ui/react-popover';
import { ArrowUp, BookOpenCheck, ChartNoAxesCombined, ClipboardList, Columns2, FileChartColumn,
  ListEnd, Plus, Search, ShieldAlert, Sparkle, Square, SquareSlash, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { followUpsAtomFamily, sessionAttachmentAtomFamily, sessionDraftAtomFamily, watchlistAtom,
  lastRunSummaryAtom, llmStateAtom, pendingRunContextAtom, sessionInteractionLockedAtom } from '../../atoms';
import { assistantContextAtom, focusPageAtom, focusSourceAtom, sameContext } from '../../atoms/assistantAtoms';
import { sendFailureAtom } from '../../atoms/assistantSend';
import { useFinagentClient } from '../../client';
import { ListingPicker } from '../layout/desktop/EntryTools';
import { ModelSelector } from './ModelSelector';
import { ThinkingSelector } from './ThinkingSelector';
import { ResearchMemoryPanel } from './ResearchMemoryPanel';
import { FollowUps } from './FollowUps';

const intents = {
  financials: FileChartColumn, compare: Columns2, risk: ShieldAlert, verify: BookOpenCheck,
  industry: ChartNoAxesCombined, portfolio: ClipboardList,
};
type Intent = keyof typeof intents;
type Props = {
  sessionId: string; start: boolean; running: boolean; stopping: boolean; stopFailed: boolean;
  onStop: () => void; onSend: () => void;
};

export function FocusComposer({ sessionId, start, running, stopping, stopFailed, onStop, onSend }: Props) {
  const { t } = useTranslation();
  const tr = (key: string, values = {}) => t('navigation.focus.' + key, values);
  const { memory } = useFinagentClient();
  const [input, setInput] = useAtom(sessionDraftAtomFamily(sessionId));
  const [failure, setFailure] = useAtom(sendFailureAtom);
  const context = useAtomValue(assistantContextAtom);
  const source = useAtomValue(focusSourceAtom);
  const page = useAtomValue(focusPageAtom);
  const [attachment, attach] = useAtom(sessionAttachmentAtomFamily(sessionId));
  const model = useAtomValue(llmStateAtom);
  const watchlist = useAtomValue(watchlistAtom);
  const last = useAtomValue(lastRunSummaryAtom);
  const pending = useAtomValue(pendingRunContextAtom);
  const locked = useAtomValue(sessionInteractionLockedAtom);
  const [queue, setQueue] = useAtom(followUpsAtomFamily(sessionId));
  const queueing = running || !!queue.after;
  const [picker, showPicker] = useState(false);
  const [options, showOptions] = useState(false);
  const [undo, setUndo] = useState<{ previous: typeof attachment; source: typeof source } | null>(null);
  const [command, setCommand] = useState<{ from: number; to: number; query: string } | null>(null);
  const [cursor, highlight] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const composer = useRef<HTMLDivElement>(null);
  const previousTop = useRef<number | null>(null);
  const { activeSymbol, comparisonSymbols, research } = context;
  const pair = comparisonSymbols?.join(' / ');
  const name = attachment?.context === context ? attachment.name : '';
  const security = name && name !== activeSymbol ? name + ' · ' + activeSymbol : activeSymbol;
  const heading = research?.reportId ? tr('reportTitle') : pair ? tr('compareTitle')
    : activeSymbol ? tr('stockTitle', { name: name || activeSymbol }) : tr('title');
  const refText = research?.evidenceIndex != null ? tr('evidence', { number: research.evidenceIndex + 1 })
    : research?.previousReportId ? t('research.compareVersions')
    : research?.reportId ? tr('reference', { id: research.reportId.slice(-6) })
    : research?.runId ? t('navigation.tasks') + ' · ' + research.runId.slice(-6) : '';
  const suggestions: Intent[] = research ? ['verify', 'risk', 'financials'] : pair ? ['compare', 'financials', 'risk']
    : activeSymbol ? ['financials', 'compare', 'risk'] : ['financials', 'industry', 'portfolio'];
  const commands = (Object.keys(intents) as Intent[]).filter(key =>
    (tr(key) + tr(key + 'Label') + key).toLowerCase().includes(command?.query.toLowerCase() ?? ''));
  const error = failure?.sessionId === sessionId ? failure : null;

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(timer);
  }, [undo]);
  useLayoutEffect(() => {
    if (start || previousTop.current == null || !composer.current) return;
    const offset = previousTop.current - composer.current.getBoundingClientRect().top;
    previousTop.current = null;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    composer.current.animate?.([{ transform: 'translateY(' + offset + 'px)' }, { transform: 'none' }],
      { duration: 220, easing: 'cubic-bezier(.2,0,0,1)' });
  }, [start]);
  useEffect(() => {
    if (command) document.getElementById('focus-command-' + cursor)?.scrollIntoView({ block: 'nearest' });
  }, [cursor, command]);

  function fill(key: Intent, shortcut = false) {
    const target = pair || activeSymbol || tr(shortcut && key === 'financials' ? 'example' : 'target');
    const prompt = tr(pair && key === 'compare' ? 'pairText' : key + 'Text', { target });
    const from = command?.from ?? input.length;
    const to = command?.to ?? from;
    const before = input.slice(0, from);
    const prefix = before && !/\s$/.test(before) ? before + '\n' : before;
    setInput(prefix + prompt + input.slice(to));
    setCommand(null);
    requestAnimationFrame(() => {
      box.current?.focus();
      const marker = target === tr('target') ? prompt.indexOf(target) : -1;
      const position = prefix.length + (marker < 0 ? prompt.length : marker);
      box.current?.setSelectionRange(position, position + (marker < 0 ? 0 : target.length));
    });
  }
  function submit() {
    if (!input.trim() || pending || stopping || command) return;
    if (queueing && last && last.sessionId === sessionId) {
      const item = { id: crypto.randomUUID(), text: input.trim(), context };
      setQueue(queue => ({
        items: [...queue.items, item],
        after: queue.items.length ? queue.after : last.workspaceContext && sameContext(last.workspaceContext, context) ? last.runId : null,
      }));
      setInput('');
    } else if (!locked && !running) {
      if (start) previousTop.current = composer.current?.getBoundingClientRect().top ?? null;
      onSend();
    }
    box.current?.focus();
  }
  function handleKey(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (command) {
      if (event.key === 'Escape') { event.preventDefault(); setCommand(null); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (commands.length) highlight((cursor + (event.key === 'ArrowDown' ? 1 : -1) + commands.length) % commands.length);
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        if (commands[cursor] && !event.repeat) fill(commands[cursor]);
        return;
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!event.repeat) submit();
    }
  }

  return <div data-testid={start ? 'assistant-start' : undefined} className={start ? 'trail-assistant-start' : 'focus-bottom'}>
    {start && <h2><Sparkle className="td-gem" size={34} />{heading}</h2>}
    <div className="trail-agent-composer" ref={composer}>
      <FollowUps sessionId={sessionId} running={running} />
      <div className="trail-assistant-composer-box">
        {(activeSymbol || pair) && <div className="focus-context" data-testid="context-chip" title={research ? tr('referenceHint') : undefined}
          data-report-id={research?.reportId} data-run-id={research?.runId} data-previous-id={research?.previousReportId} data-evidence-run-id={research?.evidenceRunId}>
          <span>{security || pair}{refText && ' · ' + refText}</span>
          <button type="button" aria-label={t('agent.context.clear')} disabled={!!pending} onClick={() => {
            setUndo({ previous: attachment, source }); attach({ page, source, context: {} }); box.current?.focus();
          }}><X size={14} /></button>
        </div>}
        {undo && sameContext(undo.source, source) && <div className="focus-restore" role="status">{tr('detached')}
          <button type="button" onClick={() => { attach(undo.previous); setUndo(null); }}>{tr('undo')}</button>
        </div>}
        <Popover.Root open={!!command} onOpenChange={open => { if (!open) setCommand(null); }}>
          <Popover.Anchor asChild><textarea ref={box} aria-label={tr('message')} data-testid="agent-input"
            rows={2} className="trail-agent-textarea" value={input} readOnly={!!pending} onKeyDown={handleKey} onSelect={event => {
              if (command && event.currentTarget.selectionStart !== command.to) setCommand(null);
            }}
            aria-expanded={!!command} aria-controls={command ? 'focus-command-list' : undefined}
            aria-activedescendant={command && commands.length ? 'focus-command-' + cursor : undefined}
            placeholder={tr(queueing ? 'next' : start ? 'placeholder' : 'continue')}
            onChange={event => {
              const { value, selectionStart } = event.target;
              setInput(value);
              const match = value.slice(0, selectionStart).match(/(?:^|\s)\/([^\s/]*)$/);
              setCommand(match ? { from: selectionStart - match[1].length - 1, to: selectionStart, query: match[1] } : null);
              highlight(0);
            }} /></Popover.Anchor>
          <Popover.Portal><Popover.Content className="focus-commands" data-command-list="" align="start" side={start ? 'bottom' : 'top'} sideOffset={start ? 64 : activeSymbol || pair ? 58 : 18}
            collisionPadding={12} onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}
            onInteractOutside={event => { if (event.target === box.current) event.preventDefault(); }}>
            <div id="focus-command-list" role="listbox" aria-label={tr('commands')}>
              {commands.map((key, i) => {
                const Icon = intents[key];
                return <button key={key} type="button" id={'focus-command-' + i} role="option" aria-selected={cursor === i}
                  onMouseMove={() => highlight(i)} onMouseDown={event => event.preventDefault()} onClick={() => fill(key)}>
                  <Icon size={16} /><b>/{tr(key)}</b><span>{tr(key + 'Label')}</span>
                </button>;
              })}
            </div>
            {!commands.length && <p role="status">{tr('noCommands')}</p>}
          </Popover.Content></Popover.Portal>
        </Popover.Root>
        <div className="trail-assistant-composer-options">
          <Popover.Root open={options} onOpenChange={showOptions}>
            <Popover.Trigger asChild><button type="button" className="focus-tool" aria-label={tr('add')} title={tr('add')} disabled={!!pending}><Plus size={18} />{start && !pair && !activeSymbol && <span>{tr('addLabel')}</span>}</button></Popover.Trigger>
            <Popover.Portal><Popover.Content align="start" side="top" sideOffset={8} collisionPadding={12} className="focus-tools">
              <button type="button" onClick={() => { showOptions(false); showPicker(true); }}><Search size={16} />{tr(pair || activeSymbol ? 'replace' : 'pick')}</button>
              {memory && (activeSymbol ? <ResearchMemoryPanel key={activeSymbol} memory={memory} symbol={activeSymbol} />
                : <p>{tr('pickMemory')}</p>)}
            </Popover.Content></Popover.Portal>
          </Popover.Root>
          <button type="button" className="focus-tool" title={tr('commands') + ' · /'} aria-label={tr('commands')} onClick={() => {
            const from = box.current?.selectionStart ?? input.length;
            box.current?.focus(); highlight(0); setCommand({ from, to: from, query: '' });
          }}><SquareSlash size={17} />{start && <span>{tr('commands')}</span>}</button>
          <span className="focus-spacer" />
          <ModelSelector compact disabled={locked} />
          {!!model.availableThinkingLevels.length && <ThinkingSelector disabled={locked} />}
          {running && <button type="button" className="focus-stop" aria-label={t('agent.panel.stop')} title={t('agent.panel.stop')}
            disabled={stopping} onClick={onStop}><Square size={14} fill="currentColor" /></button>}
          {(!running || input.trim()) && <button type="button" className="trail-agent-send" onClick={submit}
            aria-label={queueing ? tr('queue') : t('agent.panel.sendMessage')} title={queueing ? tr('queue') : t('agent.panel.sendMessage')}
            disabled={!input.trim() || !!pending || !!command || stopping || (locked && !running)}>
            {queueing ? <ListEnd size={18} /> : <ArrowUp size={20} />}
          </button>}
        </div>
      </div>
      {picker && <ListingPicker watchlist={watchlist} names={{}} mainlandOnly close={() => showPicker(false)}
        onPick={stock => {
          setUndo(null); attach({ page, source, context: { activeSymbol: stock.symbol }, name: stock.name });
          showPicker(false); requestAnimationFrame(() => box.current?.focus());
        }} />}
      {error && <div className="focus-error" role="alert"><span>{error.message}</span>
        {input.trim() === error.text && sameContext(context, error.context) && <button disabled={locked} type="button" onClick={submit}>{tr('retrySend')}</button>}
        <button type="button" aria-label={tr('dismiss')} onClick={() => setFailure(null)}><X size={15} /></button>
      </div>}
      {stopFailed && <div role="alert" className="focus-error">{t('agent.panel.stopFailed')}</div>}
      {start && <div className="trail-assistant-starter-prompts" data-testid="assistant-starter-prompts">
        {suggestions.map(key => {
          const Icon = intents[key];
          const label = activeSymbol || pair ? key + 'Label' : 'start' + key[0].toUpperCase() + key.slice(1);
          return <button type="button" key={key} disabled={!!pending} onClick={() => fill(key, true)}><Icon size={16} />{tr(label)}</button>;
        })}
      </div>}
      <div className="trail-agent-input-hint" role="status">{stopping ? t('agent.panel.stopping') : tr(queueing ? 'queueHint' : 'hint')}</div>
    </div>
  </div>;
}
