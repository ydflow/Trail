import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { Message } from '@finagent/core';

/** Flatten renderer wrappers, keeping paragraphs, tables and financial blocks intact. */
function answerBlocks(element: HTMLElement): HTMLElement[] {
  return Array.from(element.children).flatMap((child) => {
    if (!(child instanceof HTMLElement)) return [];
    return child.classList.contains('markdown-content') ? answerBlocks(child) : [child];
  });
}

// A ResizeObserver already has layout results for every answer in its delivery.
// Share the callback and skip querying the document for obviously short answers.
type MeasureAnswer = (reportedHeight?: number) => void;
const observedAnswers = new Map<Element, MeasureAnswer>();
let answerObserver: ResizeObserver | undefined;
const measureAllAnswers = () => { for (const measure of observedAnswers.values()) measure(); };

function observeAnswer(element: HTMLElement, measure: MeasureAnswer): () => void {
  if (!observedAnswers.size) {
    if (typeof ResizeObserver !== 'undefined') {
      answerObserver = new ResizeObserver((entries) => {
        for (const entry of entries) observedAnswers.get(entry.target)?.(entry.contentRect.height);
      });
    } else {
      window.addEventListener('resize', measureAllAnswers);
    }
    document.fonts?.addEventListener('loadingdone', measureAllAnswers);
  }
  observedAnswers.set(element, measure);
  answerObserver?.observe(element);
  const onLoad = () => measure();
  element.addEventListener('load', onLoad, true);
  return () => {
    element.removeEventListener('load', onLoad, true);
    answerObserver?.unobserve(element);
    observedAnswers.delete(element);
    if (observedAnswers.size) return;
    answerObserver?.disconnect();
    answerObserver = undefined;
    window.removeEventListener('resize', measureAllAnswers);
    document.fonts?.removeEventListener('loadingdone', measureAllAnswers);
  };
}

const MIN_COLLAPSE_HEIGHT = 360;

function previewHeight(element: HTMLElement, reportedHeight?: number): number | null {
  if (reportedHeight !== undefined && reportedHeight <= MIN_COLLAPSE_HEIGHT) return null;
  const bounds = element.getBoundingClientRect();
  if (bounds.height <= MIN_COLLAPSE_HEIGHT) return null;
  const markdown = element.querySelector('.markdown-content') ?? element;
  const lineHeight = Number.parseFloat(getComputedStyle(markdown).lineHeight) || 30;
  if (bounds.height <= lineHeight * 12) return null;
  const target = Math.round(lineHeight * 9);
  const visible: { block: HTMLElement; bounds: DOMRect }[] = [];
  let next: (typeof visible)[number] | undefined;
  for (const block of answerBlocks(element)) {
    const box = block.getBoundingClientRect();
    if (box.height <= 0) continue;
    const entry = { block, bounds: box };
    if (box.bottom - bounds.top > target) {
      next = entry;
      break;
    }
    visible.push(entry);
  }
  // Do not leave a new section heading or separator dangling after the preview.
  while (visible.length > 1 && /^(H[1-6]|HR)$/.test(visible[visible.length - 1].block.tagName)) next = visible.pop();
  const onlyHeading = visible.length === 1 && /^H[1-6]$/.test(visible[0].block.tagName);
  if ((!visible.length || onlyHeading) && next && /^(P|BLOCKQUOTE)$/.test(next.block.tagName)) {
    // Bound unusually long paragraphs by rendered lines, without slicing Markdown.
    const start = next.bounds.top - bounds.top;
    return Math.min(bounds.height, start + Math.max(1, Math.floor((target - start) / lineHeight)) * lineHeight);
  }
  // Oversized tables/charts move below the fold as a whole.
  return visible.length ? Math.ceil(visible[visible.length - 1].bounds.bottom - bounds.top) : 0;
}

export function useAnswerCollapse({ message, enabled, expanded, onExpandedChange }: {
  message: Message;
  enabled: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
}) {
  const contentId = useId();
  const turnRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const pendingScroll = useRef<{ scroller: HTMLElement; scrollTop: number; collapsing: boolean } | null>(null);

  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!enabled || !element) return;
    let previousHeight: number | null | undefined;
    const measure = (reportedHeight?: number) => {
      const next = previewHeight(element, reportedHeight);
      if (next !== previousHeight) {
        previousHeight = next;
        setHeight(next);
      }
    };
    measure();
    // Observe unclipped inner content, avoiding resize loops when its parent folds.
    return observeAnswer(element, measure);
  }, [message, enabled]);

  const collapsible = enabled && height !== null;
  const collapsed = collapsible && !expanded;

  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!element || !collapsed || height === null) return;
    const cutoff = element.getBoundingClientRect().top + height;
    const concealed: HTMLElement[] = [];
    const conceal = (node: HTMLElement) => {
      if (node.hasAttribute('inert') || node.hasAttribute('aria-hidden')) return;
      node.setAttribute('inert', '');
      node.setAttribute('aria-hidden', 'true');
      concealed.push(node);
    };
    // Clipping alone leaves offscreen links/buttons in keyboard and screen-reader order.
    for (const block of answerBlocks(element)) {
      const bounds = block.getBoundingClientRect();
      if (bounds.top >= cutoff - 0.5) conceal(block);
      else if (bounds.bottom > cutoff) {
        for (const target of Array.from(block.querySelectorAll<HTMLElement>('a, button, input, select, textarea, [tabindex]'))) {
          if (target.getBoundingClientRect().bottom > cutoff) conceal(target);
        }
      }
    }
    return () => {
      for (const node of concealed) {
        node.removeAttribute('inert');
        node.removeAttribute('aria-hidden');
      }
    };
  }, [collapsed, height, message]);

  useLayoutEffect(() => {
    const pending = pendingScroll.current;
    const turn = turnRef.current;
    if (!pending || !turn) return;
    pendingScroll.current = null;
    if (pending.collapsing) {
      turn.querySelector<HTMLButtonElement>('[data-testid="answer-toggle"]')?.focus({ preventScroll: true });
      pending.scroller.scrollTop += turn.getBoundingClientRect().top - pending.scroller.getBoundingClientRect().top - 16;
    } else pending.scroller.scrollTop = pending.scrollTop;
  }, [expanded]);

  const toggle = () => {
    const scroller = turnRef.current?.closest<HTMLElement>('.trail-agent-body');
    if (scroller) pendingScroll.current = { scroller, scrollTop: scroller.scrollTop, collapsing: expanded };
    onExpandedChange(!expanded);
  };
  return { contentId, turnRef, contentRef, collapsible, collapsed, height, toggle };
}
