import type { Controls } from './controls';

// The artwork is immutable JSX. Register controls only within this mounted
// screen. Delegation lets embedded controls override a clickable row.
export function interactions(root: HTMLElement) {
  const actions = new Map<Element, () => void>();
  const timers = new Set<number>();
  const abort = new AbortController();
  let escape: (() => void) | undefined;
  function on(el: Element | undefined | null, run: () => void, label?: string) {
    if (!el) return;
    actions.set(el, run);
    el.setAttribute('data-action', '');
    if (!el.matches('button, input, textarea, a, select')) {
      el.setAttribute('tabindex', '0');
      if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
    }
    if (label) el.setAttribute('aria-label', label);
    else if (!el.textContent?.trim() && !el.hasAttribute('aria-label')) {
      el.setAttribute('aria-label', el.getAttribute('title') || '查看详情');
    }
    if (el.matches('svg')) el.removeAttribute('aria-hidden');
  }
  const bind: Controls['bind'] = (query, run, label) =>
    root.querySelectorAll<HTMLElement>(query).forEach((el, i) => on(el, () => run(el, i), label));
  function activate(e: Event) {
    const target = e.target;
    if (!(target instanceof Element) || target.closest('input, textarea, select, [contenteditable=true]')) return;
    const el = target.closest('[data-action]');
    const run = el && actions.get(el);
    if (!run || el?.getAttribute('aria-disabled') === 'true') return;
    e.preventDefault();
    run();
  }
  const { signal } = abort;
  root.addEventListener('click', activate, { signal });
  root.addEventListener('keydown', e => {
    if (e.isComposing || e.defaultPrevented || e.repeat) return;
    if (e.key === 'Enter' || e.key === ' ') activate(e);
  }, { signal });
  return {
    on, bind, onEscape: (handler: () => void) => { escape = handler; },
    escape: (fallback: () => void) => (escape ?? fallback)(),
    later(ms: number, run: () => void) {
      const id = window.setTimeout(() => { timers.delete(id); run(); }, ms);
      timers.add(id);
    },
    dispose() {
      abort.abort();
      timers.forEach(id => clearTimeout(id));
      actions.clear();
    },
  };
}
