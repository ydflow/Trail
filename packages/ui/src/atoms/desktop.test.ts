import { describe, expect, it } from 'bun:test';
import { createStore } from 'jotai';
import {
  activeSymbolAtom, activeViewAtom, agentPanelVisibleAtom, desktopEnabledAtom, desktopPageAtom,
  navSectionAtom, selectDesktopSymbolAtom, selectedPositionAtom, workspaceContextAtom,
} from './workspaceAtoms';
import { activeSessionIdAtom, sessionDraftAtomFamily } from './sessionAtoms';
import { pendingResearchStrategyAtom, researchOriginAtom } from './discoverAtoms';
import { compareSymbolsAtom } from './compareAtoms';

describe('desktop opt-in', () => {
  it('keeps classic navigation and panel preference while sharing the session and draft', () => {
    const store = createStore();
    expect(store.get(desktopEnabledAtom)).toBe(false);
    store.set(navSectionAtom, 'settings');
    store.set(agentPanelVisibleAtom, false);
    store.set(activeSessionIdAtom, 'one');
    store.set(sessionDraftAtomFamily('one'), 'pending');
    store.set(desktopEnabledAtom, true);
    expect(store.get(desktopPageAtom)).toBe('desk');
    expect(store.get(agentPanelVisibleAtom)).toBe(true);
    store.set(desktopPageAtom, 'graph');
    store.set(navSectionAtom, 'portfolio');
    expect(store.get(desktopPageAtom)).toBe('portfolio');
    store.set(desktopEnabledAtom, false);
    expect(store.get(navSectionAtom)).toBe('settings');
    expect(store.get(agentPanelVisibleAtom)).toBe(false);
    expect(store.get(activeSessionIdAtom)).toBe('one');
    expect(store.get(sessionDraftAtomFamily('one'))).toBe('pending');
  });

  it('does not attach previous comparison or position to another security', () => {
    const store = createStore();
    store.set(desktopEnabledAtom, true);
    store.set(selectedPositionAtom, 'AAPL.US');
    store.set(activeViewAtom, 'chart');
    store.set(activeSymbolAtom, 'AAPL.US');
    store.set(compareSymbolsAtom, ['NVDA.US', 'TSLA.US']);
    store.set(navSectionAtom, 'compare');
    expect(store.get(workspaceContextAtom)).toEqual({ comparisonSymbols: ['NVDA.US', 'TSLA.US'] });
    store.set(selectDesktopSymbolAtom, '600519.SH');
    expect(store.get(workspaceContextAtom)).toEqual({ activeSymbol: '600519.SH', activeView: 'overview' });
    store.set(activeSymbolAtom, null);
    expect(store.get(workspaceContextAtom).activeSymbol).toBeUndefined();
  });
  it('routes from the desktop without carrying a discovery recommendation or a portfolio back-link', () => {
    const store = createStore();
    store.set(desktopEnabledAtom, true);
    store.set(pendingResearchStrategyAtom, 'technical');
    store.set(researchOriginAtom, { from: 'portfolio', label: 'AAPL.US' });
    store.set(selectDesktopSymbolAtom, '600519.SH', 'research');
    expect(store.get(navSectionAtom)).toBe('research');
    expect(store.get(researchOriginAtom)).toBeNull();
    expect(store.get(pendingResearchStrategyAtom)).toBeNull();
    store.set(desktopPageAtom, 'lab');
    expect(store.get(navSectionAtom)).toBe('evaluation');
    store.set(navSectionAtom, 'settings');
    expect(store.get(desktopPageAtom)).toBe('settings');
  });
});
